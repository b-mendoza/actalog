package snapshot

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
)

func privateDirectory(path string) error {
	if err := makePrivateDirectory(path); err != nil {
		return err
	}
	info, err := os.Lstat(path)
	if err != nil {
		return err
	}
	if !info.IsDir() {
		return fmt.Errorf("store directory is not a directory: %s", path)
	}
	return errors.Join(os.Chmod(path, directoryMode), syncDirectory(path), syncDirectory(filepath.Dir(path)))
}

func makePrivateDirectory(path string) error {
	err := os.Mkdir(path, directoryMode)
	if err == nil || errors.Is(err, fs.ErrExist) {
		return nil
	}
	if !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	if err := privateDirectory(filepath.Dir(path)); err != nil {
		return err
	}
	return os.Mkdir(path, directoryMode)
}

func syncDirectory(path string) error {
	//nolint:gosec // The caller supplies a constructed store directory to sync, not a file to deserialize.
	dir, err := os.Open(path)
	if err != nil {
		return err
	}
	return errors.Join(dir.Sync(), dir.Close())
}

func recordDirectory(dataDir string, id string) string {
	return filepath.Join(dataDir, "git", "snapshots", id)
}

func writeRecord(path string, record Record) error {
	data, err := json.Marshal(record)
	if err != nil {
		return err
	}
	file, err := os.CreateTemp(filepath.Dir(path), ".record-*")
	if err != nil {
		return err
	}
	name := file.Name()
	_, writeErr := file.Write(append(data, '\n'))
	err = errors.Join(writeErr, file.Sync(), file.Close())
	if err == nil {
		err = os.Rename(name, path)
	}
	if err != nil {
		return errors.Join(err, os.Remove(name))
	}
	return syncDirectory(filepath.Dir(path))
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
	return syncDirectory(dir)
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

func finish(dataDir string, result Result, operationErr error) (Result, error) {
	result.OK = operationErr == nil
	result.Log = "written"
	data, err := json.Marshal(result)
	if err == nil {
		err = appendLog(dataDir, append(data, '\n'))
	}
	if err == nil {
		return result, operationErr
	}
	result.OK = false
	result.Log = "failed"
	logErr := fmt.Errorf("local log failed: %w", err)
	if result.Error == nil {
		result.fail("LOG_FAILED", logErr)
	} else {
		result.Error.Message += "; " + logErr.Error()
	}
	return result, errors.Join(operationErr, logErr)
}

func appendLog(dataDir string, data []byte) error {
	if err := privateDirectory(dataDir); err != nil {
		return err
	}
	dir := filepath.Join(dataDir, "git")
	if err := privateDirectory(dir); err != nil {
		return err
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return err
	}
	writeErr := writeLog(root, data)
	return errors.Join(writeErr, root.Close(), syncDirectory(dir))
}

func writeLog(root *os.Root, data []byte) error {
	info, err := root.Lstat("log.jsonl")
	if err == nil && !info.Mode().IsRegular() {
		return errors.New("log.jsonl must be a regular file")
	}
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	file, err := root.OpenFile("log.jsonl", os.O_CREATE|os.O_WRONLY|os.O_APPEND, privateMode)
	if err != nil {
		return err
	}
	_, writeErr := file.Write(data)
	return errors.Join(writeErr, file.Chmod(privateMode), file.Sync(), file.Close())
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
