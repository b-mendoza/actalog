package main

import (
	"errors"
	"fmt"
	"strconv"
	"strings"
	"syscall"
)

// The writer and the reader take each part of a marker path from these names.
const (
	markerCall   = "faccessat"
	markerRoot   = "/dev/null/sqlite-probe-marker"
	opSetup      = "setup"
	opVerify     = "verify"
	opClose      = "close"
	commitPrefix = "commit-"
	edgeBegin    = "begin"
	edgeEnd      = "end"
)

func commitName(ordinal int) string { return commitPrefix + strconv.Itoa(ordinal) }

func markerPath(operation string, edge string) string {
	return markerRoot + "/" + operation + "/" + edge
}

func parseMarker(path string) (operation string, edge string, ok bool) {
	rest, found := strings.CutPrefix(path, markerRoot+"/")
	if !found {
		return "", "", false
	}
	return strings.Cut(rest, "/")
}

// No file can exist below /dev/null, so the call always fails with ENOTDIR.
func mark(operation string, edge string) error {
	path := markerPath(operation, edge)
	err := syscall.Access(path, 0)
	if errors.Is(err, syscall.ENOTDIR) {
		return nil
	}
	return fmt.Errorf("marker %s: %w", path, err)
}
