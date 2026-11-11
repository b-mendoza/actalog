package capture

import (
	"errors"
	"os"
	"path/filepath"
	"time"

	bolt "go.etcd.io/bbolt"
	"golang.org/x/sys/unix"
)

func openCaptureDB(path string) (*bolt.DB, error) {
	root, err := os.OpenRoot(filepath.Dir(path))
	if err != nil {
		return nil, ErrStore
	}
	db, openErr := openRootDB(root, filepath.Base(path))
	closeErr := root.Close()
	if openErr == nil && closeErr == nil {
		return db, nil
	}
	if db != nil {
		return nil, errors.Join(ErrStore, safeCloseDB(db))
	}
	return nil, ErrStore
}

func openRootDB(root *os.Root, name string) (*bolt.DB, error) {
	info, err := root.Stat(".")
	if err != nil || !info.IsDir() || info.Mode().Perm() != 0o700 {
		return nil, ErrStore
	}
	db, err := bolt.Open(name, storeFileMode, &bolt.Options{
		Timeout: time.Millisecond,
		MaxSize: MaxStoreDiskBytes,
		OpenFile: func(_ string, flags int, mode os.FileMode) (*os.File, error) {
			return openStoreFile(root, name, flags, mode)
		},
	})
	if err != nil {
		return nil, ErrStore
	}
	db.AllocSize = storePageBytes
	if err = syncStoreDirectory(root); err != nil {
		return nil, errors.Join(err, safeCloseDB(db))
	}
	return db, nil
}

// The opener keeps bbolt relative to the verified directory and rejects a
// symlink or special file. Setup/transport owns ancestor and peer trust checks.
func openStoreFile(root *os.Root, name string, flags int, mode os.FileMode) (*os.File, error) {
	file, err := root.OpenFile(name, flags|unix.O_NOFOLLOW|unix.O_NONBLOCK, mode)
	if err != nil {
		return nil, ErrStore
	}
	stat, err := file.Stat()
	if err != nil {
		return nil, errors.Join(ErrStore, file.Close())
	}
	if !stat.Mode().IsRegular() || stat.Mode().Perm() != 0o600 || stat.Size() > MaxRecoveryBytes {
		return nil, errors.Join(ErrStore, file.Close())
	}
	if validateRegular(file) != nil {
		return nil, errors.Join(ErrStore, file.Close())
	}
	return file, nil
}

func syncStoreDirectory(root *os.Root) error {
	directory, err := root.Open(".")
	if err != nil {
		return ErrStore
	}
	err = errors.Join(directory.Sync(), directory.Close())
	if err != nil {
		return ErrStore
	}
	return nil
}

func safeCloseDB(db *bolt.DB) error {
	if db.Close() != nil {
		return ErrStore
	}
	return nil
}

func storeBuckets() []string {
	return []string{"metadata", "records", "retry", "pending", "sessions", "session-records", "names", "tasks", "bindings", "active-bindings", "calls"}
}

func initializeStore(db *bolt.DB) error {
	return initializeStoreWithWait(db, 0)
}

func initializeStoreWithWait(db *bolt.DB, waits time.Duration) error {
	exists := false
	err := db.View(func(tx *bolt.Tx) error {
		// A nonempty unknown format is never treated as a new empty store.
		if key, _ := tx.Cursor().First(); key != nil {
			exists = true
			return recoverStoreState(tx, waits)
		}
		return nil
	})
	if err != nil || exists {
		return err
	}
	return db.Update(createStoreBuckets)
}

func createStoreBuckets(tx *bolt.Tx) error {
	for _, name := range storeBuckets() {
		if _, err := tx.CreateBucket([]byte(name)); err != nil {
			return err
		}
	}
	return writeState(tx, storeState{tx: tx})
}

func recoverStoreState(tx *bolt.Tx, waits time.Duration) error {
	start := time.Now()
	err := verifyStore(tx)
	if err == nil && time.Since(start) > profileWait(waits, RecoveryWait) {
		return ErrStore
	}
	return err
}

// The hot path reads only two small metadata keys, never historical records.
func readState(tx *bolt.Tx) (storeState, error) {
	state := storeState{tx: tx}
	if tx.Bucket([]byte("metadata")) == nil {
		return state, ErrStore
	}
	metadata, found := readRow[storeMetadata](&state, "metadata", "config")
	if !found || metadata.Schema != storeSchema {
		return state, ErrStore
	}
	counters, found := readRow[storeCounters](&state, "metadata", "counters")
	if !found || !counters.valid() {
		return state, ErrStore
	}
	state.Consents, state.NeedsRewrite, state.counters = metadata.Consents, metadata.NeedsRewrite, counters
	return state, state.err
}

func writeState(tx *bolt.Tx, state storeState) error {
	if state.err != nil {
		return state.err
	}
	if state.tx != tx || !state.counters.valid() {
		return ErrStore
	}
	putRow(&state, "metadata", "config", storeMetadata{Schema: storeSchema, Consents: state.Consents, NeedsRewrite: state.NeedsRewrite})
	putRow(&state, "metadata", "counters", state.counters)
	return state.err
}

func checkStoredEvent(event Event) error {
	if !event.valid() {
		return ErrSchema
	}
	if !event.contentFits() {
		return ErrCapacity
	}
	_, err := EncodeRequest(Request{Version: Version, Method: MethodSubmitEvent, Event: &event})
	if errors.Is(err, ErrFrame) {
		return ErrCapacity
	}
	if err != nil {
		return ErrSchema
	}
	return nil
}

func checkStoredResult(result SubmitResult) error {
	_, err := EncodeResponse(Response{Version: Version, Method: MethodSubmitEvent, Submit: &result})
	if errors.Is(err, ErrFrame) {
		return ErrCapacity
	}
	if err != nil {
		return ErrSchema
	}
	return nil
}

func (e Event) contentFits() bool {
	size := 0
	for _, value := range []*string{e.Data.Content.Prompt, e.Data.Content.Command, e.Data.Content.File} {
		if value != nil {
			size += len(*value)
		}
	}
	if e.Task != nil && e.Task.Instructions != nil {
		size += len(*e.Task.Instructions)
	}
	return size <= MaxBodyBytes
}
