package capture

import (
	"context"
	"errors"
	"io"
	"net"
	"os"
	"path/filepath"
	"time"

	"golang.org/x/sys/unix"
)

func verifyPeer(connection *net.UnixConn, readUID func(*net.UnixConn) (uint32, error)) error {
	uid, err := readUID(connection)
	if err != nil || int(uid) != os.Getuid() {
		return ErrTransport
	}
	return nil
}

func listenPrivate(dir *os.File) (*net.UnixListener, unix.Stat_t, error) {
	var empty unix.Stat_t
	if err := directoryUnchanged(dir); err != nil {
		return nil, empty, err
	}
	if err := prepareSocket(dir); err != nil {
		return nil, empty, err
	}
	listener, err := net.ListenUnix("unix", &net.UnixAddr{Name: filepath.Join(dir.Name(), socketName), Net: "unix"})
	if err != nil {
		return nil, empty, ErrTransport
	}
	listener.SetUnlinkOnClose(false)
	if modeErr := unix.Fchmodat(int(dir.Fd()), socketName, privateFileMode, unix.AT_SYMLINK_NOFOLLOW); modeErr != nil {
		return nil, empty, errors.Join(ErrTransport, listener.Close())
	}
	info, err := socketInfo(dir)
	if err != nil {
		return nil, empty, errors.Join(err, listener.Close())
	}
	if err := directoryUnchanged(dir); err != nil {
		return nil, empty, errors.Join(err, listener.Close())
	}
	return listener, info, nil
}

func prepareSocket(dir *os.File) error {
	old, err := socketInfo(dir)
	if errors.Is(err, unix.ENOENT) {
		return nil
	}
	if err != nil {
		return err
	}
	connection, err := net.DialTimeout("unix", filepath.Join(dir.Name(), socketName), FeedbackWait)
	if err == nil {
		return errors.Join(errUnsafe, connection.Close())
	}
	if !errors.Is(err, unix.ECONNREFUSED) {
		return errUnsafe
	}
	return removeSocket(dir, old)
}

func connectPrivate(ctx context.Context, dir *os.File, readUID func(*net.UnixConn) (uint32, error)) (*net.UnixConn, error) {
	before, err := socketInfo(dir)
	if err != nil {
		return nil, ErrTransport
	}
	if pathErr := directoryUnchanged(dir); pathErr != nil {
		return nil, pathErr
	}
	dialer := net.Dialer{}
	connection, err := dialer.DialContext(ctx, "unix", filepath.Join(dir.Name(), socketName))
	if err != nil {
		return nil, ErrTransport
	}
	socket, ok := connection.(*net.UnixConn)
	if !ok {
		return nil, errors.Join(ErrTransport, connection.Close())
	}
	if verifyErr := checkConnectedSocket(dir, socket, before, readUID); verifyErr != nil {
		return nil, errors.Join(verifyErr, socket.Close())
	}
	return socket, nil
}

func checkConnectedSocket(dir *os.File, socket *net.UnixConn, before unix.Stat_t, readUID func(*net.UnixConn) (uint32, error)) error {
	after, err := socketInfo(dir)
	if err != nil || before.Ino != after.Ino || before.Dev != after.Dev {
		return errUnsafe
	}
	return verifyPeer(socket, readUID)
}

func writeBytes(writer io.Writer, data []byte) error {
	for len(data) != 0 {
		n, err := writer.Write(data)
		if err != nil {
			return ErrTransport
		}
		if n == 0 {
			return ErrTransport
		}
		data = data[n:]
	}
	return nil
}

func writeResponse(connection *net.UnixConn, response Response) error {
	data, err := EncodeResponse(response)
	if err != nil {
		return err
	}
	return writeBytes(connection, data)
}

func setConnectionDeadline(connection *net.UnixConn, deadline time.Time) error {
	if err := connection.SetDeadline(deadline); err != nil {
		return ErrTransport
	}
	return nil
}
