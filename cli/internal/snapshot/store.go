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
	// The Git child runs in the work tree, where a store path can name another
	// file. Git writes to this open file and does not receive the path.
	err = repo.runGit(ctx, nil, file, "bundle", "create", "-", "refs/actalog/snapshots/"+id, "--not", "--remotes")
	if err == nil {
		// os.CreateTemp applies the umask, so set the mode on the open file.
		err = errors.Join(file.Chmod(privateMode), file.Sync())
	}
	err = errors.Join(err, file.Close())
	if err == nil {
		err = os.Rename(file.Name(), filepath.Join(dir, id+".bundle"))
	}
	if err != nil {
		return errors.Join(err, os.Remove(file.Name()))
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
	workTree, err := os.Stat(store.repo.path)
	if err != nil {
		return err
	}
	commonDir, err := os.Stat(store.repo.commonDir)
	if err != nil {
		return err
	}
	root, err := os.Stat("/")
	if err != nil {
		return err
	}
	check := storeWalk{workTree: workTree, commonDir: commonDir}
	if identityErr := check.checkIdentity(root); identityErr != nil {
		return identityErr
	}
	return check.inspectEntries(store)
}

func (check *storeWalk) inspectEntries(store recoveryStore) error {
	entry := "/"
	for part := range strings.SplitSeq(strings.TrimPrefix(store.bundleDir, "/"), "/") {
		entry = filepath.Join(entry, part)
		info, err := os.Lstat(entry)
		if errors.Is(err, fs.ErrNotExist) {
			err = confirmMissing(entry, strings.TrimPrefix(store.bundleDir, entry))
			if err == nil {
				return nil
			}
		}
		if checkErr := check.checkEntry(store.dataDir, entry, info, err); checkErr != nil {
			return checkErr
		}
	}
	return nil
}

func (check *storeWalk) checkEntry(dataDir string, entry string, info fs.FileInfo, err error) error {
	ancestor := strings.HasPrefix(dataDir, entry+"/")
	switch {
	case err != nil:
		// A failed lookup leaves info nil.
	case ancestor:
		err = check.checkAncestor(filepath.Dir(entry), entry, info)
	case info.Mode()&fs.ModeSymlink != 0:
		return fmt.Errorf("store directory must not be a symlink: %s", entry)
	case !info.IsDir():
		return fmt.Errorf("store directory is not a directory: %s", entry)
	default:
		return check.checkIdentity(info)
	}
	if err == nil {
		return nil
	}
	if ancestor {
		return inspectionError(dataDir, err)
	}
	return inspectionError(entry, err)
}

func inspectionError(entry string, err error) error {
	if errors.Is(err, errStoreOverlap) {
		return err
	}
	return fmt.Errorf("cannot inspect recovery store directory %q: %w", entry, err)
}

// walk takes and returns a link target's lookup spelling. All components must exist.
func (check *storeWalk) walk(dir string, path string) (string, error) {
	if filepath.IsAbs(path) {
		dir = "/"
	}
	for part := range strings.SplitSeq(path, "/") {
		if part == "" {
			continue
		}
		// A .. after a symlink can name a different parent from the lexical parent.
		next := strings.TrimSuffix(dir, "/") + "/" + part
		info, err := os.Lstat(next)
		if err != nil {
			return "", err
		}
		if err := check.checkAncestor(dir, next, info); err != nil {
			return "", err
		}
		// Keep the link spelling for the next lookup.
		// Equal directory identities do not guarantee the same mounts below them.
		dir = next
	}
	return dir, nil
}

func (check *storeWalk) checkAncestor(parent string, path string, info fs.FileInfo) error {
	if info.Mode()&fs.ModeSymlink != 0 {
		return check.checkLink(parent, path)
	}
	if !info.IsDir() {
		return &fs.PathError{Op: "stat", Path: path, Err: syscall.ENOTDIR}
	}
	return check.checkIdentity(info)
}

func (check *storeWalk) checkLink(parent string, link string) error {
	// One hop budget bounds all ancestor links, including cycles.
	const maxHops = 40
	check.hops++
	if check.hops > maxHops {
		return &fs.PathError{Op: "readlink", Path: link, Err: syscall.ELOOP}
	}
	target, err := os.Readlink(link)
	if err != nil {
		return err
	}
	// The kernel does not resolve an empty target to the link's directory.
	if target == "" {
		return &fs.PathError{Op: "readlink", Path: link, Err: syscall.ENOENT}
	}
	// A dangling symlink already occupies the path that the writer would need to create.
	textPath, err := check.walk(parent, target)
	if err != nil {
		return err
	}
	return check.checkLinkDestination(link, textPath)
}

func (check *storeWalk) checkLinkDestination(link string, textPath string) error {
	actual, err := os.Stat(link)
	if err != nil {
		return err
	}
	if identityErr := check.checkIdentity(actual); identityErr != nil {
		return identityErr
	}
	expected, err := os.Stat(textPath)
	if err != nil {
		return err
	}
	if !os.SameFile(actual, expected) {
		return fmt.Errorf("%s resolves to another file at %s", link, textPath)
	}
	return nil
}

func (check *storeWalk) checkIdentity(info fs.FileInfo) error {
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
