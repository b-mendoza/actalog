package capture

import (
	"errors"
	"os"
	"path/filepath"
	"time"

	bolt "go.etcd.io/bbolt"
)

// recoverPrivacy runs under the store mutex or before OpenStore returns. The
// durable marker survives failure between logical restriction and replacement.
// A successful rewrite excludes free pages from the active database. It does not
// erase unlinked blocks, filesystem snapshots, backups, or open external copies.
func (s *Store) recoverPrivacy() error {
	var state storeState
	err := s.db.View(func(tx *bolt.Tx) error {
		var readErr error
		state, readErr = readState(tx)
		return readErr
	})
	if err != nil {
		return err
	}
	if !state.NeedsRewrite {
		return nil
	}
	if s.beforeRewrite != nil {
		if hookErr := s.beforeRewrite(); hookErr != nil {
			return ErrStore
		}
	}
	return s.rewritePrivateState()
}

func (s *Store) rewritePrivateState() error {
	root, err := os.OpenRoot(filepath.Dir(s.path))
	if err != nil {
		return ErrStore
	}
	rewriteErr := s.replaceState(root)
	closeErr := root.Close()
	if rewriteErr != nil || closeErr != nil {
		return ErrStore
	}
	return nil
}

func (s *Store) replaceState(root *os.Root) error {
	name := filepath.Base(s.path)
	// One reserved name bounds crash leftovers to one extra image. A safe old
	// partial copy is removed before the current restricted state is copied.
	temp := name + ".rewrite"
	if err := s.prepareRewrite(root, temp); err != nil {
		return err
	}
	if err := safeCloseDB(s.db); err != nil {
		return err
	}
	s.db = nil
	if root.Rename(temp, name) != nil {
		return ErrStore
	}
	if err := syncStoreDirectory(root); err != nil {
		return err
	}
	db, err := openRootDB(root, name)
	if err != nil {
		return err
	}
	s.db = db
	return nil
}

func (s *Store) prepareRewrite(root *os.Root, name string) error {
	if err := removeRewrite(root, name); err != nil {
		return err
	}
	info, err := root.Stat(filepath.Base(s.path))
	if err != nil || info.Size() >= MaxStoreDiskBytes {
		return ErrCapacity
	}
	remaining := MaxStoreDiskBytes - int(info.Size())
	db, err := createRewriteDB(root, name, remaining)
	if err != nil {
		return err
	}
	copyErr := bolt.Compact(db, s.db, MaxBodyBytes)
	if copyErr == nil {
		copyErr = clearRewriteMarker(db)
	}
	closeErr := safeCloseDB(db)
	if copyErr != nil || closeErr != nil {
		return errors.Join(ErrStore, removeRewrite(root, name))
	}
	return nil
}

func clearRewriteMarker(db *bolt.DB) error {
	return db.Update(func(tx *bolt.Tx) error {
		state, err := readState(tx)
		if err != nil {
			return err
		}
		state.NeedsRewrite = false
		return writeState(tx, state)
	})
}

func createRewriteDB(root *os.Root, name string, remaining int) (*bolt.DB, error) {
	db, err := bolt.Open(name, storeFileMode, &bolt.Options{
		Timeout: time.Millisecond,
		MaxSize: remaining,
		OpenFile: func(_ string, flags int, mode os.FileMode) (*os.File, error) {
			return openStoreFile(root, name, flags|os.O_EXCL, mode)
		},
	})
	if err != nil {
		return nil, ErrStore
	}
	db.AllocSize = storePageBytes
	return db, nil
}

func removeRewrite(root *os.Root, name string) error {
	// Lstat rejects a substituted symlink rather than following it during cleanup.
	info, err := root.Lstat(name)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil || !info.Mode().IsRegular() || info.Mode().Perm() != storeFileMode {
		return ErrStore
	}
	if root.Remove(name) != nil {
		return ErrStore
	}
	return nil
}
