package capture

import (
	"errors"
	"os"
	"path/filepath"
	"strings"

	"golang.org/x/sys/unix"
)

const (
	controlName          = "control"
	fenceName            = "transition.lock"
	ownerName            = "owner.lock"
	socketName           = "relay.sock"
	databaseName         = "capture.db"
	privateDirectoryMode = 0o700
	privateFileMode      = 0o600
	maxSocketPath        = 103 // Darwin's sockaddr_un is the smaller supported representation.
)

var errUnsafe = errors.New("capture: unsafe or unavailable private path")

// openPrivateDirectory walks each ancestor without following symlinks. Sticky,
// root-owned temporary parents are allowed; the final directory is always private.
func openPrivateDirectory(path string) (*os.File, error) {
	if !filepath.IsAbs(path) || filepath.Clean(path) != path || len(filepath.Join(path, socketName)) > maxSocketPath {
		return nil, errUnsafe
	}
	fd, err := unix.Open("/", unix.O_RDONLY|unix.O_DIRECTORY|unix.O_CLOEXEC, 0)
	if err != nil {
		return nil, errUnsafe
	}
	return walkPrivateDirectory(fd, path)
}

func walkPrivateDirectory(fd int, path string) (*os.File, error) {
	parts := strings.Split(strings.TrimPrefix(path, "/"), "/")
	for i, part := range parts {
		next, openErr := unix.Openat(fd, part, unix.O_RDONLY|unix.O_DIRECTORY|unix.O_NOFOLLOW|unix.O_CLOEXEC, 0)
		closeErr := unix.Close(fd)
		if openErr != nil {
			return nil, errUnsafe
		}
		if closeErr != nil {
			return nil, errors.Join(errUnsafe, unix.Close(next))
		}
		fd = next
		if err := checkDirectory(fd, i == len(parts)-1); err != nil {
			return nil, errors.Join(err, unix.Close(fd))
		}
	}
	return os.NewFile(uintptr(fd), path), nil
}

func checkDirectory(fd int, final bool) error {
	var stat unix.Stat_t
	if unix.Fstat(fd, &stat) != nil {
		return errUnsafe
	}
	if final {
		return checkPrivateMode(stat)
	}
	if int(stat.Uid) != os.Getuid() && stat.Uid != 0 {
		return errUnsafe
	}
	if stat.Mode&0o022 != 0 && (stat.Uid != 0 || stat.Mode&unix.S_ISVTX == 0) {
		return errUnsafe
	}
	return nil
}

func checkPrivateMode(stat unix.Stat_t) error {
	if int(stat.Uid) != os.Getuid() || stat.Mode&0o777 != privateDirectoryMode {
		return errUnsafe
	}
	return nil
}

func openControlFile(dir *os.File, name string) (*os.File, error) {
	fd, err := unix.Openat(int(dir.Fd()), name, unix.O_RDONLY|unix.O_NONBLOCK|unix.O_NOFOLLOW|unix.O_CLOEXEC, 0)
	if err != nil {
		return nil, errUnsafe
	}
	file := os.NewFile(uintptr(fd), name)
	if err := validateRegular(file); err != nil {
		return nil, errors.Join(err, file.Close())
	}
	return file, nil
}

func validateRegular(file *os.File) error {
	var stat unix.Stat_t
	if unix.Fstat(int(file.Fd()), &stat) != nil {
		return errUnsafe
	}
	if stat.Mode&unix.S_IFMT != unix.S_IFREG || stat.Mode&0o777 != privateFileMode || int(stat.Uid) != os.Getuid() || stat.Nlink != 1 {
		return errUnsafe
	}
	return nil
}

func sameObject(a *os.File, b *os.File) bool {
	first, err := a.Stat()
	if err != nil {
		return false
	}
	second, err := b.Stat()
	return err == nil && os.SameFile(first, second)
}

func directoryUnchanged(dir *os.File) error {
	current, err := openPrivateDirectory(dir.Name())
	if err != nil {
		return err
	}
	same := sameObject(dir, current)
	closeErr := current.Close()
	if !same {
		return errors.Join(errUnsafe, closeErr)
	}
	return closeErr
}

func socketInfo(dir *os.File) (unix.Stat_t, error) {
	var info unix.Stat_t
	err := unix.Fstatat(int(dir.Fd()), socketName, &info, unix.AT_SYMLINK_NOFOLLOW)
	if err != nil {
		return info, err
	}
	if info.Mode&unix.S_IFMT != unix.S_IFSOCK || info.Mode&0o777 != privateFileMode || int(info.Uid) != os.Getuid() {
		return info, errUnsafe
	}
	return info, nil
}

func removeSocket(dir *os.File, expected unix.Stat_t) error {
	info, err := socketInfo(dir)
	if errors.Is(err, unix.ENOENT) {
		return nil
	}
	if err != nil || info.Ino != expected.Ino || info.Dev != expected.Dev {
		return errUnsafe
	}
	return unix.Unlinkat(int(dir.Fd()), socketName, 0)
}
