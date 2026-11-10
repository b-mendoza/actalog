package main

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/require"
	"golang.org/x/sys/unix"
)

func TestClaimAuthentication(t *testing.T) {
	path, err := filepath.EvalSymlinks(t.TempDir())
	require.NoError(t, err)
	//nolint:gosec // The private fixture directory needs owner traversal, not file permissions.
	require.NoError(t, os.Chmod(path, 0o700))
	root, err := os.OpenRoot(path)
	require.NoError(t, err)
	defer func() { require.NoError(t, root.Close()) }()
	owner, err := root.OpenFile("owner", os.O_CREATE|os.O_EXCL|os.O_RDONLY, privateMode)
	require.NoError(t, err)
	defer func() { require.NoError(t, owner.Close()) }()
	require.EqualError(t, authenticateClaim(owner, root.Name()), "coordination inode is unclaimed")
	require.NoError(t, unix.Flock(int(owner.Fd()), unix.LOCK_EX|unix.LOCK_NB))
	require.NoError(t, authenticateClaim(owner, root.Name()))
	unrelated, err := root.OpenFile("other", os.O_CREATE|os.O_EXCL|os.O_RDONLY, privateMode)
	require.NoError(t, err)
	require.EqualError(t, authenticateClaim(unrelated, root.Name()), "wrong coordination inode")
	require.NoError(t, unrelated.Close())
	impostor, err := root.Open("owner")
	require.NoError(t, err)
	require.ErrorIs(t, authenticateClaim(impostor, root.Name()), unix.EWOULDBLOCK)
	require.NoError(t, impostor.Close())
}
