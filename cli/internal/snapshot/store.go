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
	check, err := loadRoots(store.repo)
	if err != nil {
		return err
	}
	parent := filepath.Dir(store.dataDir)
	dir, err := check.walk("/", parent, strings.TrimPrefix(store.bundleDir, parent))
	if err != nil {
		return inspectionError(store.dataDir, err)
	}
	if dir == "" {
		// A directory above the data directory is absent, so the store is absent.
		return nil
	}
	return check.inspectEntries(store)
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
	err = check.checkIdentity(root)
	return check, err
}

func (store recoveryStore) entriesToInspect() []string {
	entries := []string{store.dataDir, store.logDir, store.bundleDir}
	if store.dataDir == "/" {
		return entries[1:] // loadRoots checked the root itself.
	}
	return entries
}

func (check *storeWalk) inspectEntries(store recoveryStore) error {
	for _, entry := range store.entriesToInspect() {
		info, err := os.Lstat(entry)
		switch {
		case errors.Is(err, fs.ErrNotExist):
			if missingErr := confirmMissing(entry, strings.TrimPrefix(store.bundleDir, entry)); missingErr != nil {
				return inspectionError(entry, missingErr)
			}
			return nil
		case err != nil:
			return inspectionError(entry, err)
		}
		if err := check.checkEntry(entry, info); err != nil {
			return err
		}
	}
	return nil
}

func (check *storeWalk) checkEntry(entry string, info fs.FileInfo) error {
	if info.Mode()&fs.ModeSymlink != 0 {
		return fmt.Errorf("store directory must not be a symlink: %s", entry)
	}
	if !info.IsDir() {
		return fmt.Errorf("store directory is not a directory: %s", entry)
	}
	return check.checkIdentity(info)
}

func inspectionError(entry string, err error) error {
	if errors.Is(err, errStoreOverlap) {
		return err
	}
	return fmt.Errorf("cannot inspect recovery store directory %q: %w", entry, err)
}

// walk takes and returns a lookup spelling: the path as written for the kernel.
// With a storeTail, an absent component returns "", nil only if all longer
// prefixes through that tail are absent. All link target components must exist.
// checkStore uses the spelling only to detect an absent ancestor; inspectEntries
// uses the configured entry paths.
func (check *storeWalk) walk(dir string, path string, storeTail string) (string, error) {
	if filepath.IsAbs(path) {
		dir = "/"
	}
	for path != "" {
		part, tail, _ := strings.Cut(path, "/")
		next, err := check.resolveComponent(dir, part, storeTail != "")
		if err != nil {
			return "", err
		}
		if next == "" {
			return "", confirmMissing(filepath.Join(dir, part), filepath.Join(tail, storeTail))
		}
		dir, path = next, tail
	}
	return dir, nil
}

// resolveComponent returns an empty path and a nil error for an allowed missing entry.
// A missing entry in a symlink target is an error.
func (check *storeWalk) resolveComponent(dir string, part string, allowMissing bool) (string, error) {
	if part == "" {
		return dir, nil
	}
	// A .. after a symlink can name a different parent from the lexical parent.
	path := strings.TrimSuffix(dir, "/") + "/" + part
	info, err := os.Lstat(path)
	if allowMissing && errors.Is(err, fs.ErrNotExist) {
		return "", nil
	}
	if err != nil {
		return "", err
	}
	if err := check.checkAncestor(dir, path, info); err != nil {
		return "", err
	}
	// Keep the link spelling for the next lookup.
	// Equal directory identities do not guarantee the same mounts below them.
	return path, nil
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
	textPath, err := check.walk(parent, target, "")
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
