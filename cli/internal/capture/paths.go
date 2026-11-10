package capture

import (
	"errors"
	"os"

	"golang.org/x/sys/unix"
)

const privateFileMode = 0o600

var errUnsafe = errors.New("capture: unsafe or unavailable private path")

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
