package main

import (
	"bufio"
	"encoding/binary"
	"encoding/json"
	"errors"
	"io"
	"net"
	"os"
	"runtime"
	"time"

	bolt "go.etcd.io/bbolt"
	"golang.org/x/sys/unix"
)

const (
	proofFrameBytes = 65536
	proofIOWait     = 5 * time.Second
)

type proofOptions struct {
	StressReservations bool   `json:"stress_reservations"`
	Root               string `json:"root"`
	Owner              int    `json:"owner"`
	Transition         int    `json:"transition"`
	Stage              string `json:"stage"`
	LostReply          bool   `json:"lost_reply"`
	RecoveryBytes      int64  `json:"recovery_bytes"`
	RecoveryRecords    int    `json:"recovery_records"`
}

type faultGate struct {
	stage  string
	input  *bufio.Scanner
	output *json.Encoder
	fdPeak int
}

func (g *faultGate) hit(stage string) error {
	if g.stage != stage {
		return nil
	}
	if err := g.output.Encode(proofReply{Phase: stage}); err != nil {
		return err
	}
	if !g.input.Scan() {
		return errors.New("fault barrier closed")
	}
	return nil
}

type proofReply struct {
	Phase string `json:"phase"`
	Count int    `json:"count"`
	Bytes int    `json:"bytes"`
	NS    int64  `json:"ns"`
	RSS   int64  `json:"rss_bytes"`
	FDs   int    `json:"fds"`
	Heap  uint64 `json:"heap_bytes"`
}

func proofChild(raw string) error {
	var options proofOptions
	if err := json.Unmarshal([]byte(raw), &options); err != nil {
		return err
	}
	owner := os.NewFile(uintptr(options.Owner), "claimed-owner")
	if owner == nil {
		return errors.New("missing inherited claim")
	}
	err := proofOwned(options, owner)
	return errors.Join(err, owner.Close())
}

func proofOwned(options proofOptions, owner *os.File) error {
	if err := authenticateClaim(owner, options.Root); err != nil {
		return err
	}
	gate := &faultGate{stage: options.Stage, input: bufio.NewScanner(os.Stdin), output: json.NewEncoder(os.Stdout)}
	registerLibraryFault(gate)
	if err := proofAdoption(options, gate); err != nil {
		return err
	}
	if err := gate.hit("open"); err != nil {
		return err
	}
	if err := proofHistorySize(options); err != nil {
		return err
	}
	reserved := proofReservations(options.StressReservations)
	started := time.Now()
	db, err := bolt.Open("records.db", privateMode, &bolt.Options{Timeout: proofIOWait})
	if err != nil {
		return err
	}
	bodyErr := proofRecovered(db, gate, started, options)
	closeErr := gate.hit("close")
	result := errors.Join(bodyErr, closeErr, db.Close())
	runtime.KeepAlive(reserved)
	return result
}

func proofAdoption(options proofOptions, gate *faultGate) error {
	if err := gate.hit("adoption"); err != nil {
		return err
	}
	if err := proofControl(options); err != nil {
		return err
	}
	if options.LostReply {
		return nil
	}
	return gate.output.Encode(proofReply{Phase: "adopted"})
}

func proofControl(options proofOptions) error {
	transition := os.NewFile(uintptr(options.Transition), "transition")
	if transition == nil {
		return errors.New("missing transition")
	}
	root, err := trustedDirectory(options.Root)
	if err != nil {
		return errors.Join(err, transition.Close())
	}
	bodyErr := checkTransition(root, transition)
	return errors.Join(bodyErr, unix.Close(root), transition.Close())
}

func checkTransition(root int, inherited *os.File) error {
	expected, err := unix.Openat(root, "transition", unix.O_RDONLY|unix.O_NOFOLLOW|unix.O_NONBLOCK|unix.O_CLOEXEC, 0)
	if err != nil {
		return err
	}
	bodyErr := sameObject(expected, int(inherited.Fd()))
	return errors.Join(bodyErr, unix.Close(expected))
}

func sameObject(expected int, actual int) error {
	var a unix.Stat_t
	var b unix.Stat_t
	if err := unix.Fstat(expected, &a); err != nil {
		return err
	}
	if err := unix.Fstat(actual, &b); err != nil {
		return err
	}
	if a.Ino != b.Ino || a.Dev != b.Dev {
		return errors.New("wrong transition inode")
	}
	return checkEnabled()
}

func checkEnabled() error {
	fd, err := unix.Open("state", unix.O_RDONLY|unix.O_NOFOLLOW|unix.O_NONBLOCK|unix.O_CLOEXEC, 0)
	if err != nil {
		return err
	}
	state := os.NewFile(uintptr(fd), "state")
	bodyErr := readEnabled(state)
	return errors.Join(bodyErr, state.Close())
}

func readEnabled(state *os.File) error {
	if err := validateOwner(state); err != nil {
		return err
	}
	const stateBound = 129
	data, err := io.ReadAll(io.LimitReader(state, stateBound))
	if err != nil {
		return err
	}
	var value struct {
		Version int  `json:"version"`
		Enabled bool `json:"enabled"`
	}
	if err := json.Unmarshal(data, &value); err != nil {
		return err
	}
	if value.Version != 1 || !value.Enabled {
		return errors.New("capture off")
	}
	return nil
}

func proofRecovered(db *bolt.DB, gate *faultGate, started time.Time, options proofOptions) error {
	if err := gate.hit("recovery"); err != nil {
		return err
	}
	if err := recoverProofSpool(db); err != nil {
		return err
	}
	count, bytes, err := recoverValues(db)
	if err != nil {
		return err
	}
	if options.RecoveryRecords > 0 && count > options.RecoveryRecords {
		return errors.New("history exceeds probe recovery profile")
	}
	listener, err := proofListen()
	if err != nil {
		return err
	}
	bodyErr := proofServing(db, gate, listener, proofReply{Phase: "ready", Count: count, Bytes: bytes, NS: time.Since(started).Nanoseconds()})
	return errors.Join(bodyErr, listener.Close())
}

func proofServing(db *bolt.DB, gate *faultGate, listener net.Listener, ready proofReply) error {
	if err := resources(&ready); err != nil {
		return err
	}
	if err := gate.output.Encode(ready); err != nil {
		return err
	}
	for {
		stop, err := proofAccept(db, gate, listener)
		if err != nil {
			return err
		}
		if stop {
			return gate.hit("shutdown")
		}
	}
}

func proofAccept(db *bolt.DB, gate *faultGate, listener net.Listener) (bool, error) {
	conn, err := listener.Accept()
	if err != nil {
		return false, err
	}
	stop, bodyErr := proofConnection(db, gate, conn)
	return stop, errors.Join(bodyErr, conn.Close())
}

func proofConnection(db *bolt.DB, gate *faultGate, conn net.Conn) (bool, error) {
	if err := conn.SetDeadline(time.Now().Add(proofIOWait)); err != nil {
		return false, err
	}
	payload, err := readProofFrame(conn)
	if err != nil {
		return false, err
	}
	if string(payload) != "stop" {
		if admissionErr := proofAdmission(gate); admissionErr != nil {
			return false, writeProofFrame(conn, []byte(`{"phase":"gap"}`))
		}
	}
	data, err := proofResponse(db, gate, payload)
	if err != nil {
		return false, err
	}
	return string(payload) == "stop", writeProofFrame(conn, data)
}

func proofResponse(db *bolt.DB, gate *faultGate, payload []byte) ([]byte, error) {
	started := time.Now()
	reply, err := proofOperation(db, gate, payload)
	if err != nil {
		return nil, err
	}
	reply.NS = time.Since(started).Nanoseconds()
	if resourceErr := resources(&reply); resourceErr != nil {
		return nil, resourceErr
	}
	if reply.FDs > gate.fdPeak {
		gate.fdPeak = reply.FDs
	}
	reply.FDs = gate.fdPeak
	data, err := json.Marshal(reply)
	if err != nil {
		return nil, err
	}
	return data, nil
}

func readProofFrame(reader io.Reader) ([]byte, error) {
	var length uint32
	if err := binary.Read(reader, binary.BigEndian, &length); err != nil {
		return nil, err
	}
	if length == 0 || length > proofFrameBytes {
		return nil, errors.New("invalid frame length")
	}
	payload := make([]byte, length)
	_, err := io.ReadFull(reader, payload)
	return payload, err
}

func writeProofFrame(writer io.Writer, payload []byte) error {
	if len(payload) == 0 || len(payload) > proofFrameBytes {
		return errors.New("oversize response")
	}
	//nolint:gosec // encoding/binary requires uint32; the frame length is bounded above.
	if err := binary.Write(writer, binary.BigEndian, uint32(len(payload))); err != nil {
		return err
	}
	_, err := writer.Write(payload)
	return err
}

func proofOperation(db *bolt.DB, gate *faultGate, payload []byte) (proofReply, error) {
	switch string(payload) {
	case "spool-fill":
		const spoolCount = 4096
		const spoolSize = 4096
		return proofSpoolFill(db, spoolCount, spoolSize)
	case "spool-fill-max":
		const maxSpoolCount = 256
		return proofSpoolFill(db, maxSpoolCount, proofFrameBytes)
	case "spool-replay":
		return proofSpoolReplay(db)
	case "stop":
		return proofReply{Phase: "stopping"}, nil
	case "feedback":
		count, bytes, err := recoverValues(db)
		return proofReply{Phase: "feedback", Count: count, Bytes: bytes}, err
	default:
		return proofWrite(db, gate, payload)
	}
}

func proofWrite(db *bolt.DB, gate *faultGate, payload []byte) (proofReply, error) {
	if err := gate.hit("write"); err != nil {
		return proofReply{}, err
	}
	err := db.Update(func(tx *bolt.Tx) error { return proofTransaction(tx, payload) })
	if err != nil {
		return proofReply{}, err
	}
	if err := gate.hit("reply"); err != nil {
		return proofReply{}, err
	}
	return proofReply{Phase: "durable", Bytes: len(payload)}, nil
}

// Four effects share one actual durable transaction, using synthetic values.
func proofTransaction(tx *bolt.Tx, payload []byte) error {
	for _, name := range []string{"events", "retry", "binding", "issuance"} {
		bucket, err := tx.CreateBucketIfNotExists([]byte(name))
		if err != nil {
			return err
		}
		if err := bucket.Put([]byte("proof-event"), payload); err != nil {
			return err
		}
	}
	return nil
}

func resources(reply *proofReply) error {
	var usage unix.Rusage
	if err := unix.Getrusage(unix.RUSAGE_SELF, &usage); err != nil {
		return err
	}
	reply.RSS = usage.Maxrss // Darwin reports bytes. Linux evidence is not claimed.
	entries, err := os.ReadDir("/dev/fd")
	if err != nil {
		return err
	}
	reply.FDs = len(entries)
	var memory runtime.MemStats
	runtime.ReadMemStats(&memory)
	reply.Heap = memory.HeapAlloc
	return nil
}

// parseProof preserves the original three-argument prototype entry point.
func parseProof(args []string) (bool, error) {
	if len(args) != 2 || args[0] != "proof" {
		return false, nil
	}
	return true, proofChild(args[1])
}

func proofAdmission(gate *faultGate) error {
	fd, err := unix.Open("transition", unix.O_RDONLY|unix.O_NOFOLLOW|unix.O_NONBLOCK|unix.O_CLOEXEC, 0)
	if err != nil {
		return err
	}
	file := os.NewFile(uintptr(fd), "admission-fence")
	bodyErr := proofFence(file, gate)
	return errors.Join(bodyErr, file.Close())
}

func proofFence(file *os.File, gate *faultGate) error {
	if err := validateOwner(file); err != nil {
		return err
	}
	if err := unix.Flock(int(file.Fd()), unix.LOCK_SH|unix.LOCK_NB); err != nil {
		return err
	}
	fd, err := unix.Open("state", unix.O_RDONLY|unix.O_NOFOLLOW|unix.O_NONBLOCK|unix.O_CLOEXEC, 0)
	if err != nil {
		return err
	}
	state := os.NewFile(uintptr(fd), "admission-state")
	observed := proofReply{}
	sampleErr := resources(&observed)
	if observed.FDs > gate.fdPeak {
		gate.fdPeak = observed.FDs
	}
	return errors.Join(sampleErr, readEnabled(state), state.Close())
}

func proofHistorySize(options proofOptions) error {
	if options.RecoveryBytes == 0 {
		return nil
	}
	info, err := os.Stat("records.db")
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if info.Size() > options.RecoveryBytes {
		return errors.New("history exceeds probe recovery profile")
	}
	return nil
}

// Materialize the proposed queue's worst-case five encoded/sanitized copies.
// This is resource stress data, not production queue or admission wiring.
func proofReservations(enabled bool) [][]byte {
	if !enabled {
		return nil
	}
	const queueItems = 64
	const copies = 5
	const pageStride = 4096
	reserved := make([][]byte, queueItems*copies)
	for index := range reserved {
		reserved[index] = make([]byte, proofFrameBytes)
		for offset := 0; offset < proofFrameBytes; offset += pageStride {
			reserved[index][offset] = 1
		}
	}
	return reserved
}
