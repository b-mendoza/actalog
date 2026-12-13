package main

import (
	"errors"
	"fmt"
	"syscall"
)

const (
	markerRoot = "/dev/null/sqlite-probe-marker"
	edgeBegin  = "begin"
	edgeEnd    = "end"
	edgeCommit = "commit"
)

// No file can exist below /dev/null, so the call always fails with ENOTDIR.
func mark(operation string, edge string) error {
	path := markerRoot + "/" + operation + "/" + edge
	err := syscall.Access(path, 0)
	if errors.Is(err, syscall.ENOTDIR) {
		return nil
	}
	return fmt.Errorf("marker %s: %w", path, err)
}

func step(name string, body func() error) error {
	if err := mark(name, edgeBegin); err != nil {
		return err
	}
	return errors.Join(body(), mark(name, edgeEnd))
}
