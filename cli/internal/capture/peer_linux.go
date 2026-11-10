package capture

import (
	"net"

	"golang.org/x/sys/unix"
)

func peerUID(connection *net.UnixConn) (uint32, error) {
	raw, err := connection.SyscallConn()
	if err != nil {
		return 0, ErrTransport
	}
	var uid uint32
	var credentialErr error
	err = raw.Control(func(fd uintptr) {
		credential, readErr := unix.GetsockoptUcred(int(fd), unix.SOL_SOCKET, unix.SO_PEERCRED)
		credentialErr = readErr
		if readErr == nil {
			uid = credential.Uid
		}
	})
	if err != nil || credentialErr != nil {
		return 0, ErrTransport
	}
	return uid, nil
}
