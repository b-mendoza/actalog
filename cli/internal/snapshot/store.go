package snapshot

import (
	"context"
	"encoding/hex"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"strings"

	"actalog/internal/recovery"
)

const privateMode = 0o600

func validateObjectID(id string) error {
	const sha1Length, sha256Length = 40, 64
	if len(id) != sha1Length && len(id) != sha256Length {
		return errors.New("invalid snapshot commit SHA")
	}
	_, err := hex.DecodeString(id)
	return err
}

func (repo repository) writeBundle(ctx context.Context, dir string, id string) error {
	file, err := os.CreateTemp(dir, ".bundle-*")
	if err != nil {
		return err
	}
	name := file.Name()
	if closeErr := file.Close(); closeErr != nil {
		return errors.Join(closeErr, os.Remove(name))
	}
	_, err = repo.git(ctx, "bundle", "create", name, "refs/actalog/snapshots/"+id, "--not", "--remotes")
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
		err = os.Rename(name, filepath.Join(dir, id+".bundle"))
	}
	if err != nil {
		return errors.Join(err, os.Remove(name))
	}
	return recovery.SyncDirectory(dir)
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

func (repo repository) bundleCommit(ctx context.Context, bundle string, ref string) (string, error) {
	output, err := repo.git(ctx, "bundle", "list-heads", bundle, ref)
	if err != nil {
		return "", err
	}
	sha, name, found := strings.Cut(strings.TrimSpace(string(output)), " ")
	if !found || name != ref {
		return "", errors.New("snapshot bundle does not contain its expected ref")
	}
	if validationErr := validateObjectID(sha); validationErr != nil {
		return "", validationErr
	}
	return sha, nil
}
