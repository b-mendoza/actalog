// Command stepa is a disposable storage/ownership measurement prototype.
package main

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"runtime"
	"strconv"
	"time"

	bolt "go.etcd.io/bbolt"
	"golang.org/x/sys/unix"
)

const privateMode = 0o600

type observation struct {
	Phase string `json:"phase"`
	NS    int64  `json:"ns"`
	Count int    `json:"count"`
	Bytes int    `json:"bytes"`
	Heap  uint64 `json:"heap"`
}

func main() {
	if err := run(os.Args[1:], os.Stdin, os.Stdout); err != nil {
		// The prototype emits fixed errors, never rejected payloads.
		if encodeErr := json.NewEncoder(os.Stdout).Encode(observation{Phase: "failed"}); encodeErr != nil {
			os.Exit(2)
		}
		os.Exit(1)
	}
}

func run(args []string, input io.Reader, output io.Writer) error {
	if handled, err := parseProof(args); handled {
		return err
	}
	const argumentCount = 3
	if len(args) != argumentCount {
		return errors.New("invalid arguments")
	}
	if args[0] == "seed" {
		return seed(args[1], args[2])
	}
	descriptor, err := strconv.Atoi(args[2])
	if err != nil {
		return err
	}
	owner := os.NewFile(uintptr(descriptor), "inherited-owner")
	if owner == nil {
		return errors.New("missing owner")
	}
	err = relay(args, input, output, owner)
	return errors.Join(err, owner.Close())
}

func relay(args []string, input io.Reader, output io.Writer, owner *os.File) error {
	if err := validateOwner(owner); err != nil {
		return err
	}
	scanner := bufio.NewScanner(input)
	encoder := json.NewEncoder(output)
	if err := encoder.Encode(observation{Phase: "adopted"}); err != nil {
		return err
	}
	// A pipe barrier holds the actual open boundary without pretending to cancel I/O.
	if args[0] == "hold" && !scanner.Scan() {
		return errors.New("barrier closed")
	}
	started := time.Now()
	db, err := bolt.Open(args[1], privateMode, &bolt.Options{Timeout: time.Second})
	if err != nil {
		return err
	}
	bodyErr := serve(db, scanner, encoder, started)
	return errors.Join(bodyErr, db.Close())
}

func validateOwner(owner *os.File) error {
	var stat unix.Stat_t
	if err := unix.Fstat(int(owner.Fd()), &stat); err != nil {
		return err
	}
	if stat.Mode&unix.S_IFMT != unix.S_IFREG || stat.Mode&0o777 != 0o600 || int64(stat.Uid) != int64(os.Getuid()) {
		return errors.New("unsafe owner")
	}
	return nil
}

func serve(db *bolt.DB, scanner *bufio.Scanner, encoder *json.Encoder, started time.Time) error {
	count, bytes, err := recoverValues(db)
	if err != nil {
		return err
	}
	var memory runtime.MemStats
	runtime.ReadMemStats(&memory)
	if err := encoder.Encode(observation{Phase: "ready", NS: time.Since(started).Nanoseconds(), Count: count, Bytes: bytes, Heap: memory.HeapAlloc}); err != nil {
		return err
	}
	return commands(db, scanner, encoder)
}

func commands(db *bolt.DB, scanner *bufio.Scanner, encoder *json.Encoder) error {
	for scanner.Scan() {
		started := time.Now()
		if scanner.Text() == "stop" {
			return nil
		}
		if err := operation(db, scanner.Text()); err != nil {
			return err
		}
		if err := encoder.Encode(observation{Phase: scanner.Text(), NS: time.Since(started).Nanoseconds()}); err != nil {
			return err
		}
	}
	return scanner.Err()
}

func operation(db *bolt.DB, name string) error {
	switch name {
	case "feedback":
		return db.View(func(tx *bolt.Tx) error { _ = tx.Bucket([]byte("events")); return nil })
	case "write":
		return db.Update(func(tx *bolt.Tx) error {
			bucket, err := tx.CreateBucketIfNotExists([]byte("events"))
			if err != nil {
				return err
			}
			return bucket.Put([]byte("next"), []byte("synthetic event"))
		})
	default:
		return errors.New("invalid operation")
	}
}

func recoverValues(db *bolt.DB) (count int, bytes int, err error) {
	err = db.View(func(tx *bolt.Tx) error {
		bucket := tx.Bucket([]byte("events"))
		if bucket == nil {
			return nil
		}
		return bucket.ForEach(func(_, value []byte) error { count++; bytes += len(value); return nil })
	})
	return count, bytes, err
}

func seed(path string, size string) error {
	count, err := strconv.Atoi(size)
	if err != nil {
		return err
	}
	db, err := bolt.Open(path, privateMode, nil)
	if err != nil {
		return err
	}
	bodyErr := db.Update(func(tx *bolt.Tx) error { return populate(tx, count) })
	return errors.Join(bodyErr, db.Close())
}

func populate(tx *bolt.Tx, count int) error {
	bucket, createErr := tx.CreateBucketIfNotExists([]byte("events"))
	if createErr != nil {
		return createErr
	}
	const eventBytes = 4096
	payload := make([]byte, eventBytes)
	for index := range count {
		if putErr := bucket.Put(fmt.Appendf(nil, "%08d", index), payload); putErr != nil {
			return putErr
		}
	}
	return nil
}
