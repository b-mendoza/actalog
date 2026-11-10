package main

import (
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
	"golang.org/x/sys/unix"
)

// TestInheritedChild is a process fixture, never a startup timing sample.
func TestInheritedChild(t *testing.T) {
	if len(os.Args) < 2 || os.Args[len(os.Args)-2] != "inherited-child" {
		return
	}
	owner := os.NewFile(3, "owner")
	require.NoError(t, authenticateClaim(owner, os.Args[len(os.Args)-1]))
	ready := os.NewFile(4, "ready")
	_, err := ready.WriteString("ready")
	require.NoError(t, err)
	require.NoError(t, ready.Close())
	_, err = io.Copy(io.Discard, os.Stdin)
	require.NoError(t, err)
	require.NoError(t, owner.Close())
}

// Removing ExtraFiles or unlocking in parent cleanup breaks this exclusion test.
func TestExtraFilesContinuousOwnership(t *testing.T) {
	path, err := filepath.EvalSymlinks(t.TempDir())
	require.NoError(t, err)
	//nolint:gosec // The private fixture directory needs owner traversal.
	require.NoError(t, os.Chmod(path, 0o700))
	root, err := os.OpenRoot(path)
	require.NoError(t, err)
	t.Cleanup(func() { require.NoError(t, root.Close()) })
	owner, err := root.OpenFile("owner", os.O_CREATE|os.O_EXCL|os.O_RDONLY, privateMode)
	require.NoError(t, err)
	require.NoError(t, unix.Flock(int(owner.Fd()), unix.LOCK_EX|unix.LOCK_NB))
	executable, err := os.Executable()
	require.NoError(t, err)
	readyRead, readyWrite, err := os.Pipe()
	require.NoError(t, err)
	//nolint:gosec // The subprocess is this test executable, returned by os.Executable.
	cmd := exec.Command(executable, "-test.run=^TestInheritedChild$", "--", "inherited-child", path)
	cmd.ExtraFiles = []*os.File{owner, readyWrite}
	gate, err := cmd.StdinPipe()
	require.NoError(t, err)
	require.NoError(t, cmd.Start())
	t.Cleanup(func() {
		require.NoError(t, gate.Close())
		require.NoError(t, cmd.Wait())
		require.NoError(t, readyRead.Close())
	})
	require.NoError(t, owner.Close()) // LOCK_UN here would release the child's claim.
	require.NoError(t, readyWrite.Close())
	ready, err := io.ReadAll(readyRead)
	require.NoError(t, err)
	require.Equal(t, "ready", string(ready))
	contender, err := root.Open("owner")
	require.NoError(t, err)
	defer func() { require.NoError(t, contender.Close()) }()
	require.ErrorIs(t, unix.Flock(int(contender.Fd()), unix.LOCK_EX|unix.LOCK_NB), unix.EWOULDBLOCK)
}

func TestUnsafeInheritedObjectRefusesStorage(t *testing.T) {
	dir, err := os.Open(t.TempDir())
	require.NoError(t, err)
	require.EqualError(t, validateOwner(dir), "unsafe owner")
	require.NoError(t, dir.Close())
}

func TestUnsafeRelayRefusesBeforeReady(t *testing.T) {
	path := filepath.Join(t.TempDir(), "records.db")
	require.NoError(t, seed(path, "2"))
	var output strings.Builder
	// The process driver tests actual inheritance. Here the directory descriptor
	// must be rejected before storage open.
	dir, err := os.Open(t.TempDir())
	require.NoError(t, err)
	require.EqualError(t, relay([]string{"relay", path, "0"}, strings.NewReader("stop\n"), &output, dir), "unsafe owner")
	require.NoError(t, dir.Close())
	require.Empty(t, output.String())
}

func TestInvalidArguments(t *testing.T) {
	require.Error(t, run(nil, strings.NewReader(""), io.Discard))
}
