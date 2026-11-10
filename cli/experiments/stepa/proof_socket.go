package main

import (
	"errors"
	"net"
	"os"

	"golang.org/x/sys/unix"
)

// Only an authenticated singleton owner may remove a stale owned socket.
func proofListen() (net.Listener, error) {
	if err := removeProofSocket(); err != nil {
		return nil, err
	}
	listener, err := net.Listen("unix", "relay.sock")
	if err != nil {
		return nil, err
	}
	if err := os.Chmod("relay.sock", privateMode); err != nil {
		return nil, errors.Join(err, listener.Close())
	}
	return listener, nil
}

func removeProofSocket() error {
	var info unix.Stat_t
	err := unix.Lstat("relay.sock", &info)
	if errors.Is(err, unix.ENOENT) {
		return nil
	}
	if err != nil {
		return err
	}
	if info.Mode&unix.S_IFMT != unix.S_IFSOCK || int64(info.Uid) != int64(os.Getuid()) {
		return errors.New("unsafe existing socket object")
	}
	return os.Remove("relay.sock")
}
