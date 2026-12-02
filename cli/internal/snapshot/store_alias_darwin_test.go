package snapshot

import (
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
	"syscall"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestRecoveryStoreRejectsDarwinVolumeAlias(t *testing.T) {
	for _, tc := range []struct{ name, data, created string }{
		// The alias names a directory in the work tree. data is the data directory
		// below the alias. created is the first entry that a command would create there.
		{name: "alias_above_data_directory", data: "data", created: "data"},
		{name: "alias_at_data_directory", data: "", created: "git"},
	} {
		t.Run(tc.name, func(t *testing.T) {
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
			require.True(t, os.SameFile(subInfo, inodeInfo))

			result := Rollback(t.Context(), repo, filepath.Join(inode, tc.data), callerID)
			requireRefusal(t, result, "INVALID_INPUT")
			require.Equal(t, "not_attempted", result.Log)
			require.Equal(t, new(callerID), result.SnapshotID)
			requireAbsent(t, filepath.Join(sub, tc.created))
			requireAbsent(t, filepath.Join(repo, ".git", "actalog"))
		})
	}
}

func TestRecoveryStoreRejectsEmptyLinkTarget(t *testing.T) {
	base := t.TempDir()
	repo := filepath.Join(base, "repo")
	newDirtyRecoveryRepoAt(t, repo)
	link := filepath.Join(base, "em", "L")
	require.NoError(t, os.Mkdir(filepath.Dir(link), 0o700))
	require.NoError(t, os.Symlink("", link))

	result := Snapshot(t.Context(), repo, filepath.Join(link, "data"))
	requireRefusal(t, result, "INVALID_INPUT")
	require.Equal(t, "not_attempted", result.Log)
	requireAbsent(t, filepath.Join(repo, ".git", "actalog"))
}
