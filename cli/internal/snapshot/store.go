package snapshot

import (
	"context"
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"strings"

	"actalog/internal/recovery"
)

func recordDirectory(dataDir string, id string) string {
	return filepath.Join(dataDir, "git", "snapshots", id)
}

func writeRecord(path string, record Record) error {
	file, err := os.CreateTemp(filepath.Dir(path), ".record-*")
	if err != nil {
		return err
	}
	name := file.Name()
	writeErr := json.NewEncoder(file).Encode(record)
	err = errors.Join(writeErr, file.Sync(), file.Close())
	if err == nil {
		err = os.Rename(name, path)
	}
	if err != nil {
		return errors.Join(err, os.Remove(name))
	}
	return recovery.SyncDirectory(filepath.Dir(path))
}

func (repo repository) writeBundle(ctx context.Context, dir string, ref string) error {
	file, err := os.CreateTemp(dir, ".bundle-*")
	if err != nil {
		return err
	}
	name := file.Name()
	if closeErr := file.Close(); closeErr != nil {
		return errors.Join(closeErr, os.Remove(name))
	}
	_, err = repo.git(ctx, "bundle", "create", name, ref, "--not", "--remotes")
	if err != nil {
		return errors.Join(err, os.Remove(name))
	}
	//nolint:gosec // name is the private temporary bundle created in this function.
	file, err = os.OpenFile(name, os.O_RDWR, privateMode)
	if err != nil {
		return errors.Join(err, os.Remove(name))
	}
	err = errors.Join(file.Chmod(privateMode), file.Sync(), file.Close())
	if err == nil {
		err = os.Rename(name, filepath.Join(dir, "snapshot.bundle"))
	}
	if err != nil {
		return errors.Join(err, os.Remove(name))
	}
	return recovery.SyncDirectory(dir)
}

func loadRecord(dataDir string, id string) (Record, error) {
	var record Record
	root, err := os.OpenRoot(dataDir)
	if err != nil {
		return record, err
	}
	data, readErr := root.ReadFile(filepath.Join("git", "snapshots", id, "record.json"))
	err = errors.Join(readErr, root.Close())
	if err != nil {
		return record, err
	}
	if err := json.Unmarshal(data, &record); err != nil {
		return record, err
	}
	return record, invalidRecord(record, id)
}

func (repo repository) checkStore(dataDir string) error {
	destination, err := resolveStorePath(dataDir)
	if err != nil {
		return err
	}
	return errors.Join(outsidePath(repo.commonDir, destination), outsidePath(repo.path, destination))
}

func outsidePath(root string, destination string) error {
	relative, err := filepath.Rel(root, destination)
	if err != nil {
		return err
	}
	if relative != ".." && !strings.HasPrefix(relative, ".."+string(filepath.Separator)) {
		return errors.New("ACTALOG_DATA_DIR must be outside the repository work tree and Git directory")
	}
	return nil
}

func resolveStorePath(path string) (string, error) {
	resolved, err := filepath.EvalSymlinks(path)
	if err == nil {
		return resolved, nil
	}
	if !errors.Is(err, fs.ErrNotExist) {
		return "", err
	}
	parent, err := resolveStorePath(filepath.Dir(path))
	if err != nil {
		return "", err
	}
	return filepath.Join(parent, filepath.Base(path)), nil
}
