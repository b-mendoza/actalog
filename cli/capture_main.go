package main

import (
	"context"
	"os"
	"runtime/debug"

	"actalog/internal/capture"
)

const (
	captureMemoryLimit = 256 << 20
	inheritedOwnerFD   = 3
	inheritedFenceFD   = 4
)

// This private exec target is not a lifecycle command. Valid inherited locks
// are required before it can open storage. No health configuration is loaded.
func runCaptureOwner(ctx context.Context, args []string) int {
	if len(args) != 2 {
		return 1
	}
	debug.SetMemoryLimit(captureMemoryLimit)
	owner := os.NewFile(inheritedOwnerFD, "capture-owner")
	fence := os.NewFile(inheritedFenceFD, "capture-transition")
	if capture.RunOwner(ctx, capture.InheritedOwner{Directory: args[1], Owner: owner, Fence: fence}, capture.RuntimeOptions{}) != nil {
		return 1
	}
	return 0
}
