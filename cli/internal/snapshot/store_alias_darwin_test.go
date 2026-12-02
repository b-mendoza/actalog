package snapshot

import (
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestRecoveryStoreRejectsDarwinVolumeAlias(t *testing.T) {
	repo := newTestRepo(t)
	sub := filepath.Join(repo, "sub")
	require.NoError(t, os.Mkdir(sub, 0o700))
	var stat syscall.Stat_t
	require.NoError(t, syscall.Stat(sub, &stat))
	device := filepath.Join(string(filepath.Separator), ".vol", strconv.FormatInt(int64(stat.Dev), 10))
	inode := filepath.Join(device, strconv.FormatUint(stat.Ino, 10))
	// The kernel resolves the inode alias although its parent path does not exist.
	_, err := os.Lstat(device)
	require.ErrorIs(t, err, fs.ErrNotExist)
	subInfo, err := os.Stat(sub)
	require.NoError(t, err)
	inodeInfo, err := os.Lstat(inode)
	require.NoError(t, err)
	require.True(t, inodeInfo.IsDir())
	require.True(t, os.SameFile(subInfo, inodeInfo))
	data := filepath.Join(inode, "data")
	requireAbsent(t, data)
	requireAbsent(t, filepath.Join(sub, "data"))
	requireAbsent(t, filepath.Join(repo, ".git", "actalog"))

	_, guardErr := openRecoveryStore(t.Context(), repo, data)
	require.NotNil(t, guardErr)
	require.Equal(t, "INVALID_INPUT", guardErr.Code)
	cause, ok := strings.CutPrefix(guardErr.Message, fmt.Sprintf("cannot inspect recovery store directory %q: ", data))
	require.True(t, ok, "%s", guardErr.Message)
	require.Contains(t, cause, inode)

	result := Rollback(t.Context(), repo, data, callerID)
	requireRefusal(t, result, "INVALID_INPUT")
	require.Equal(t, guardErr.Message, result.Error.Message)
	require.Equal(t, "not_attempted", result.Log)
	require.Equal(t, new(callerID), result.SnapshotID)

	requireAbsent(t, data)
	requireAbsent(t, filepath.Join(sub, "data"))
	requireAbsent(t, filepath.Join(repo, ".git", "actalog"))
	require.Equal(t, "base\n", readFile(t, filepath.Join(repo, "file.txt")))
}

func TestRecoveryStoreRejectsEmptyLinkTarget(t *testing.T) {
	base := t.TempDir()
	repo := filepath.Join(base, "repo")
	newDirtyRecoveryRepoAt(t, repo)
	link := filepath.Join(base, "em", "L")
	require.NoError(t, os.Mkdir(filepath.Dir(link), 0o700))
	require.NoError(t, os.Symlink("", link))
	requireStoreLinkTarget(t, link, "")
	_, err := os.Stat(link)
	require.ErrorIs(t, err, fs.ErrNotExist)
	data := filepath.Join(link, "data")

	result := Snapshot(t.Context(), repo, data)
	requireRefusal(t, result, "INVALID_INPUT")
	cause, ok := strings.CutPrefix(result.Error.Message, fmt.Sprintf("cannot inspect recovery store directory %q: ", data))
	require.True(t, ok, "%s", result.Error.Message)
	require.Contains(t, cause, link)
	require.Contains(t, cause, syscall.ENOENT.Error())
	require.Equal(t, "not_attempted", result.Log)
	require.Nil(t, result.SnapshotID)

	require.Equal(t, "dirty\n", readFile(t, filepath.Join(repo, "file.txt")))
	require.Empty(t, runGit(t, repo, "stash", "list"))
	requireAbsent(t, filepath.Join(repo, ".git", "actalog"))
}
