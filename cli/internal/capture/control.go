package capture

import (
	"errors"
	"io"
	"os"
	"path/filepath"

	"golang.org/x/sys/unix"
)

const (
	enabledControl  = "capture-control-1\non\n"
	disabledControl = "capture-control-1\noff\n"
	maxControlBytes = 64
)

// boundaryHook observes the real operation immediately before it runs. A nil
// hook is the production default. Holds do not automatically cancel disk I/O.
type boundaryHook func(string) error

func atBoundary(hook boundaryHook, name string) error {
	if hook != nil {
		return hook(name)
	}
	return nil
}

func tryLock(file *os.File, exclusive bool) error {
	mode := unix.LOCK_SH
	if exclusive {
		mode = unix.LOCK_EX
	}
	if unix.Flock(int(file.Fd()), mode|unix.LOCK_NB) != nil {
		return errContended
	}
	return nil
}

var (
	errDisabled  = errors.New("capture: disabled")
	errContended = errors.New("capture: coordination busy")
)

// Setup is explicit non-hook initialization. It creates no parents and never
// overwrites valid policy. In particular, repair cannot silently enable off.
func Setup(path string, enabled bool) error {
	parent, err := openPrivateDirectory(filepath.Dir(path))
	if err != nil {
		return err
	}
	createErr := unix.Mkdirat(int(parent.Fd()), filepath.Base(path), privateDirectoryMode)
	closeErr := parent.Close()
	if createErr != nil && !errors.Is(createErr, unix.EEXIST) {
		return errors.Join(errUnsafe, closeErr)
	}
	if closeErr != nil {
		return closeErr
	}
	dir, err := openPrivateDirectory(path)
	if err != nil {
		return err
	}
	setupErr := setupDirectory(dir, enabled)
	return errors.Join(setupErr, dir.Close())
}

func setupDirectory(dir *os.File, enabled bool) error {
	fence, err := provisionLock(dir, fenceName)
	if err != nil {
		return err
	}
	setupErr := setupFenced(dir, fence, enabled)
	return errors.Join(setupErr, fence.Close())
}

func setupFenced(dir *os.File, fence *os.File, enabled bool) error {
	if err := tryLock(fence, true); err != nil {
		return err
	}
	owner, err := provisionLock(dir, ownerName)
	if err != nil {
		return err
	}
	setupErr := initializeControl(dir, owner, enabled)
	return errors.Join(setupErr, owner.Close())
}

func initializeControl(dir *os.File, owner *os.File, enabled bool) error {
	if err := tryLock(owner, true); err != nil {
		return err
	}
	if _, err := readControl(dir, nil); err == nil {
		return nil
	}
	var info unix.Stat_t
	err := unix.Fstatat(int(dir.Fd()), controlName, &info, unix.AT_SYMLINK_NOFOLLOW)
	if !errors.Is(err, unix.ENOENT) {
		return errUnsafe
	}
	return persistControl(dir, enabled, nil)
}

func provisionLock(dir *os.File, name string) (*os.File, error) {
	fd, err := unix.Openat(int(dir.Fd()), name, unix.O_RDONLY|unix.O_CREAT|unix.O_EXCL|unix.O_NOFOLLOW|unix.O_CLOEXEC, privateFileMode)
	if errors.Is(err, unix.EEXIST) {
		return openControlFile(dir, name)
	}
	if err != nil {
		return nil, errUnsafe
	}
	file := os.NewFile(uintptr(fd), name)
	if syncErr := errors.Join(validateRegular(file), file.Sync(), dir.Sync()); syncErr != nil {
		return nil, errors.Join(syncErr, file.Close())
	}
	return file, nil
}

func readControl(dir *os.File, hook boundaryHook) (bool, error) {
	file, err := openControlFile(dir, controlName)
	if err != nil {
		return false, err
	}
	enabled, readErr := readControlValue(file, hook)
	closeErr := file.Close()
	return enabled && readErr == nil && closeErr == nil, errors.Join(readErr, closeErr)
}

func readControlValue(file *os.File, hook boundaryHook) (bool, error) {
	if err := atBoundary(hook, "control-read"); err != nil {
		return false, err
	}
	data, err := io.ReadAll(io.LimitReader(file, maxControlBytes+1))
	if err != nil {
		return false, errUnsafe
	}
	switch string(data) {
	case enabledControl:
		return true, nil
	case disabledControl:
		return false, nil
	default:
		return false, errUnsafe
	}
}

func persistControl(dir *os.File, enabled bool, hook boundaryHook) error {
	if err := atBoundary(hook, "control-write"); err != nil {
		return err
	}
	data := disabledControl
	if enabled {
		data = enabledControl
	}
	const temporary = "control.next"
	fd, err := unix.Openat(int(dir.Fd()), temporary, unix.O_WRONLY|unix.O_CREAT|unix.O_EXCL|unix.O_NOFOLLOW|unix.O_CLOEXEC, privateFileMode)
	if err != nil {
		return errUnsafe
	}
	file := os.NewFile(uintptr(fd), temporary)
	_, writeErr := file.WriteString(data)
	err = errors.Join(writeErr, file.Sync(), file.Close())
	if err != nil {
		return errors.Join(errUnsafe, unix.Unlinkat(int(dir.Fd()), temporary, 0))
	}
	if renameErr := unix.Renameat(int(dir.Fd()), temporary, int(dir.Fd()), controlName); renameErr != nil {
		return errUnsafe
	}
	if dir.Sync() != nil {
		return errUnsafe
	}
	return nil
}

type launchClaim struct {
	directory *os.File
	fence     *os.File
	owner     *os.File
}

func checkEnabled(path string, hook boundaryHook) (*launchClaim, error) {
	dir, err := openPrivateDirectory(path)
	if err != nil {
		return nil, err
	}
	if boundaryErr := atBoundary(hook, "lock-open"); boundaryErr != nil {
		return nil, errors.Join(boundaryErr, dir.Close())
	}
	fence, err := openControlFile(dir, fenceName)
	if err != nil {
		return nil, errors.Join(err, dir.Close())
	}
	claim := &launchClaim{directory: dir, fence: fence}
	if lockErr := tryLock(fence, false); lockErr != nil {
		return nil, errors.Join(lockErr, claim.close())
	}
	enabled, err := readControl(dir, hook)
	if err != nil {
		return nil, errors.Join(err, claim.close())
	}
	if !enabled {
		return nil, errors.Join(errDisabled, claim.close())
	}
	return claim, nil
}

func claimLaunch(path string) (*launchClaim, error) {
	claim, err := checkEnabled(path, nil)
	if err != nil {
		return nil, err
	}
	if claimErr := claim.acquireOwner(nil); claimErr != nil {
		return nil, errors.Join(claimErr, claim.close())
	}
	return claim, nil
}

func (c *launchClaim) acquireOwner(hook boundaryHook) error {
	if err := atBoundary(hook, "owner-open"); err != nil {
		return err
	}
	owner, err := openControlFile(c.directory, ownerName)
	if err != nil {
		return err
	}
	c.owner = owner
	return tryLock(owner, true)
}

func (c *launchClaim) close() error {
	var err error
	if c.owner != nil {
		err = c.owner.Close()
		c.owner = nil
	}
	if c.fence != nil {
		err = errors.Join(err, c.fence.Close())
		c.fence = nil
	}
	if c.directory != nil {
		err = errors.Join(err, c.directory.Close())
		c.directory = nil
	}
	return err // No LOCK_UN: it would unlock the inherited open description too.
}

// Enable is an explicit non-hook operation. It refuses a live owner and clears
// disablement durably before a later hook can obtain permission to start.
func Enable(path string) error {
	dir, err := openPrivateDirectory(path)
	if err != nil {
		return err
	}
	enableErr := enableDirectory(dir)
	return errors.Join(enableErr, dir.Close())
}

func enableDirectory(dir *os.File) error {
	fence, err := openControlFile(dir, fenceName)
	if err != nil {
		return err
	}
	enableErr := enableFenced(dir, fence)
	return errors.Join(enableErr, fence.Close())
}

func enableFenced(dir *os.File, fence *os.File) error {
	if err := tryLock(fence, true); err != nil {
		return err
	}
	owner, err := openControlFile(dir, ownerName)
	if err != nil {
		return err
	}
	enableErr := enableOwned(dir, owner)
	return errors.Join(enableErr, owner.Close())
}

func enableOwned(dir *os.File, owner *os.File) error {
	if err := tryLock(owner, true); err != nil {
		return err
	}
	if _, err := readControl(dir, nil); err != nil {
		return err
	}
	return persistControl(dir, true, nil)
}

func validateInheritance(dir *os.File, owner *os.File, fence *os.File) error {
	if owner == nil || fence == nil {
		return errUnsafe
	}
	for name, inherited := range map[string]*os.File{ownerName: owner, fenceName: fence} {
		if err := validateInheritedFile(dir, name, inherited); err != nil {
			return err
		}
	}
	probe, err := openControlFile(dir, ownerName)
	if err != nil {
		return err
	}
	lockErr := checkInheritedClaim(owner, fence, probe)
	return errors.Join(lockErr, probe.Close())
}

func checkInheritedClaim(owner *os.File, fence *os.File, probe *os.File) error {
	if tryLock(probe, true) == nil {
		return errUnsafe
	}
	if err := tryLock(owner, true); err != nil {
		return err
	}
	return tryLock(fence, false)
}

func validateInheritedFile(dir *os.File, name string, inherited *os.File) error {
	if validateRegular(inherited) != nil {
		return errUnsafe
	}
	current, err := openControlFile(dir, name)
	if err != nil {
		return err
	}
	same := sameObject(inherited, current)
	closeErr := current.Close()
	if !same {
		return errors.Join(errUnsafe, closeErr)
	}
	return closeErr
}

// Repair recovers interrupted control publication under both stable locks.
// Valid on/off state is unchanged. Missing or corrupt state becomes off, never on.
func Repair(path string) error {
	dir, err := openPrivateDirectory(path)
	if err != nil {
		return err
	}
	repairErr := repairDirectory(dir)
	return errors.Join(repairErr, dir.Close())
}

func repairDirectory(dir *os.File) error {
	fence, err := openControlFile(dir, fenceName)
	if err != nil {
		return err
	}
	repairErr := repairFenced(dir, fence)
	return errors.Join(repairErr, fence.Close())
}

func repairFenced(dir *os.File, fence *os.File) error {
	if err := tryLock(fence, true); err != nil {
		return err
	}
	owner, err := openControlFile(dir, ownerName)
	if err != nil {
		return err
	}
	repairErr := repairOwned(dir, owner)
	return errors.Join(repairErr, owner.Close())
}

func repairOwned(dir *os.File, owner *os.File) error {
	if err := tryLock(owner, true); err != nil {
		return err
	}
	_, readErr := readControl(dir, nil)
	if err := validateOptionalControl(dir, controlName); err != nil {
		return err
	}
	if err := validateOptionalControl(dir, "control.next"); err != nil {
		return err
	}
	removeErr := unix.Unlinkat(int(dir.Fd()), "control.next", 0)
	if removeErr != nil && !errors.Is(removeErr, unix.ENOENT) {
		return errUnsafe
	}
	if readErr == nil {
		return nil
	}
	return persistControl(dir, false, nil)
}

func validateOptionalControl(dir *os.File, name string) error {
	var stat unix.Stat_t
	err := unix.Fstatat(int(dir.Fd()), name, &stat, unix.AT_SYMLINK_NOFOLLOW)
	if errors.Is(err, unix.ENOENT) {
		return nil
	}
	if err != nil {
		return errUnsafe
	}
	file, err := openControlFile(dir, name)
	if err != nil {
		return err
	}
	return file.Close()
}

func storePath(dir *os.File) string { return filepath.Join(dir.Name(), databaseName) }
