package main

import (
	"errors"
	"os"
	"path/filepath"
	"strings"

	"golang.org/x/sys/unix"
)

// authenticateClaim rejects both unrelated files and unlocked descriptions of
// the trusted inode. Reasserting LOCK_EX on the owning description never drops
// its existing claim; a different description fails while that claim is held.
func authenticateClaim(owner *os.File, path string) error {
	root, err := trustedDirectory(path)
	if err != nil {
		return err
	}
	bodyErr := checkClaim(root, owner)
	return errors.Join(bodyErr, unix.Close(root))
}

func trustedDirectory(path string) (int, error) {
	if !filepath.IsAbs(path) {
		return -1, errors.New("relative control path")
	}
	fd, err := unix.Open("/", unix.O_RDONLY|unix.O_DIRECTORY|unix.O_CLOEXEC, 0)
	if err != nil {
		return -1, err
	}
	for part := range strings.SplitSeq(strings.TrimPrefix(filepath.Clean(path), "/"), "/") {
		next, openErr := unix.Openat(fd, part, unix.O_RDONLY|unix.O_DIRECTORY|unix.O_NOFOLLOW|unix.O_CLOEXEC, 0)
		closeErr := unix.Close(fd)
		if openErr != nil {
			return -1, errors.Join(openErr, closeErr)
		}
		fd = next
	}
	if err := validateDirectory(fd); err != nil {
		return -1, errors.Join(err, unix.Close(fd))
	}
	return fd, nil
}

func validateDirectory(fd int) error {
	var stat unix.Stat_t
	if err := unix.Fstat(fd, &stat); err != nil {
		return err
	}
	const directoryMode = 0o700
	if stat.Mode&0o777 != directoryMode || int64(stat.Uid) != int64(os.Getuid()) {
		return errors.New("unsafe control directory")
	}
	return nil
}

func checkClaim(root int, owner *os.File) error {
	probe, err := unix.Openat(root, "owner", unix.O_RDONLY|unix.O_NOFOLLOW|unix.O_NONBLOCK|unix.O_CLOEXEC, 0)
	if err != nil {
		return err
	}
	bodyErr := compareClaim(probe, owner)
	return errors.Join(bodyErr, unix.Close(probe))
}

func compareClaim(probe int, owner *os.File) error {
	if err := validateOwner(owner); err != nil {
		return err
	}
	var actual unix.Stat_t
	var expected unix.Stat_t
	if err := unix.Fstat(int(owner.Fd()), &actual); err != nil {
		return err
	}
	if err := unix.Fstat(probe, &expected); err != nil {
		return err
	}
	if actual.Dev != expected.Dev || actual.Ino != expected.Ino {
		return errors.New("wrong coordination inode")
	}
	return verifyHeldDescription(probe, int(owner.Fd()))
}

func verifyHeldDescription(probe int, inherited int) error {
	err := unix.Flock(probe, unix.LOCK_EX|unix.LOCK_NB)
	if err == nil {
		return errors.New("coordination inode is unclaimed")
	}
	if !errors.Is(err, unix.EWOULDBLOCK) {
		return err
	}
	return unix.Flock(inherited, unix.LOCK_EX|unix.LOCK_NB)
}
