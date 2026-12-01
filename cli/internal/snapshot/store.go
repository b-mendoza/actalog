package snapshot

import (
	"context"
	"encoding/hex"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"syscall"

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

var errStoreOverlap = errors.New("the paths to ACTALOG_DATA_DIR, its git directory, and its git/snapshots directory must not enter the work tree or the common Git directory")

type storeWalk struct {
	workTree  fs.FileInfo
	commonDir fs.FileInfo
	hops      int
}

// A recovery operation can change a symlink in the work tree even if the
// symlink points outside the work tree.
func (store recoveryStore) checkStore() error {
	check, err := loadRoots(store.repo)
	if err != nil {
		return err
	}
	for _, candidate := range []string{store.dataDir, store.logDir, store.bundleDir} {
		if err := check.checkCandidate(candidate); err != nil {
			return err
		}
	}
	return nil
}

func loadRoots(repo repository) (*storeWalk, error) {
	workTree, err := os.Stat(repo.path)
	if err != nil {
		return nil, err
	}
	commonDir, err := os.Stat(repo.commonDir)
	if err != nil {
		return nil, err
	}
	root, err := os.Stat("/")
	if err != nil {
		return nil, err
	}
	check := &storeWalk{workTree: workTree, commonDir: commonDir}
	err = check.checkDirectory("/", root)
	return check, err
}

func (check *storeWalk) checkCandidate(candidate string) error {
	check.hops = 0
	_, err := check.walk("/", candidate, true)
	if err == nil || errors.Is(err, errStoreOverlap) {
		return err
	}
	return fmt.Errorf("cannot inspect recovery store directory %q: %w", candidate, err)
}

func (check *storeWalk) walk(dir string, path string, allowMissing bool) (string, error) {
	if filepath.IsAbs(path) {
		dir = "/"
	}
	for path != "" {
		part, tail, _ := strings.Cut(path, "/")
		next, err := check.resolveComponent(dir, part, allowMissing)
		if err != nil {
			return "", err
		}
		if next == "" {
			return "", confirmMissing(filepath.Join(dir, part), tail)
		}
		dir, path = next, tail
	}
	return dir, nil
}

// resolveComponent returns an empty path and a nil error for an allowed missing entry.
// A missing entry in a symlink target is an error.
func (check *storeWalk) resolveComponent(dir string, part string, allowMissing bool) (string, error) {
	if part == "" || part == "." {
		return dir, nil
	}
	path := filepath.Join(dir, part)
	info, err := os.Lstat(path)
	if allowMissing && errors.Is(err, fs.ErrNotExist) {
		return "", nil
	}
	if err != nil {
		return "", err
	}
	if info.Mode()&fs.ModeSymlink != 0 {
		return check.follow(path)
	}
	if err := check.checkDirectory(path, info); err != nil {
		return "", err
	}
	return path, nil
}

func (check *storeWalk) follow(link string) (string, error) {
	// Share the hop budget across all targets in one candidate to bound cycles.
	const maxHops = 40
	check.hops++
	if check.hops > maxHops {
		return "", &fs.PathError{Op: "readlink", Path: link, Err: syscall.ELOOP}
	}
	target, err := os.Readlink(link)
	if err != nil {
		return "", err
	}
	// The kernel does not resolve an empty target to the link's directory.
	if target == "" {
		return "", &fs.PathError{Op: "readlink", Path: link, Err: syscall.ENOENT}
	}
	// A dangling symlink already occupies the path that the writer would need to create.
	return check.walk(filepath.Dir(link), target, false)
}

func (check *storeWalk) checkDirectory(path string, info fs.FileInfo) error {
	if !info.IsDir() {
		return &fs.PathError{Op: "stat", Path: path, Err: syscall.ENOTDIR}
	}
	if os.SameFile(info, check.workTree) || os.SameFile(info, check.commonDir) {
		return errStoreOverlap
	}
	return nil
}

func confirmMissing(missing string, tail string) error {
	// A kernel alias can resolve a longer prefix even if its parent does not exist.
	prefix := missing
	for part := range strings.SplitSeq(tail, "/") {
		if part == "" {
			continue
		}
		prefix = filepath.Join(prefix, part)
		_, err := os.Lstat(prefix)
		if err == nil {
			return fmt.Errorf("%s exists below the missing entry %s", prefix, missing)
		}
		if !errors.Is(err, fs.ErrNotExist) {
			return err
		}
	}
	return nil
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
