package snapshot

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"actalog/internal/recovery"
)

// /proc/self/cwd names the working directory of the process that resolves it.
// The Git child runs in the work tree, so the same spelling names the mirror there.
const processStore = "/proc/self/cwd/data"

// newProcessPathRepo makes a dirty repository at repo below the returned
// directory. The repository tracks a placeholder in data/git/snapshots, the
// mirror of the store. The test process moves to out, so processStore names
// out/data there.
func newProcessPathRepo(t *testing.T) string {
	t.Helper()
	base := t.TempDir()
	repo := filepath.Join(base, "repo")
	newDirtyRecoveryRepoAt(t, repo)
	mirror := filepath.Join(repo, "data", "git", "snapshots")
	require.NoError(t, os.MkdirAll(mirror, 0o700))
	require.NoError(t, os.WriteFile(filepath.Join(mirror, ".keep"), nil, 0o600))
	runGit(t, repo, "add", "data/git/snapshots/.keep")
	runGit(t, repo, "commit", "-m", "placeholder")
	out := filepath.Join(base, "out")
	require.NoError(t, os.Mkdir(out, 0o700))
	t.Chdir(out)
	return base
}

func TestSnapshotUsesCheckedBundleDirectoryAcrossGitProcess(t *testing.T) {
	base := newProcessPathRepo(t)
	repo, data := filepath.Join(base, "repo"), filepath.Join(base, "out", "data")

	result := Snapshot(t.Context(), repo, processStore)
	require.True(t, result.OK, "%+v", result.Error)
	require.Equal(t, "written", result.Log)
	require.NotNil(t, result.SnapshotID)

	bundle := savedBundle(data, *result.SnapshotID)
	info, err := os.Stat(bundle)
	require.NoError(t, err)
	require.Equal(t, os.FileMode(0o600), info.Mode().Perm())
	ref := "refs/actalog/snapshots/" + *result.SnapshotID
	heads := strings.Fields(runGit(t, repo, "bundle", "list-heads", bundle, ref))
	require.Equal(t, []string{strings.TrimSpace(runGit(t, repo, "rev-parse", ref)), ref}, heads)
	require.Equal(t, []recovery.Result{result}, readResultLog(t, data))
	entries, err := os.ReadDir(filepath.Join(repo, "data", "git", "snapshots"))
	require.NoError(t, err)
	require.Len(t, entries, 1)
	require.Equal(t, ".keep", entries[0].Name())
}
