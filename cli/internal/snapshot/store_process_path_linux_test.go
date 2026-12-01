package snapshot

import (
	"fmt"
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

func TestRollbackReadsCheckedBundleAcrossGitProcess(t *testing.T) {
	base := newProcessPathRepo(t)
	repo := filepath.Join(base, "repo")
	file := filepath.Join(repo, "file.txt")
	saved := Snapshot(t.Context(), repo, filepath.Join(base, "out", "data"))
	require.True(t, saved.OK, "%+v", saved.Error)
	require.NotNil(t, saved.SnapshotID)
	// The mirror holds the same ref with different contents.
	// The absent local ref forces rollback to fetch from a bundle.
	ref := "refs/actalog/snapshots/" + *saved.SnapshotID
	runGit(t, repo, "update-ref", "-d", ref)
	require.NoError(t, os.WriteFile(file, []byte("work tree\n"), 0o600))
	runGit(t, repo, "stash", "push", "--message", "other")
	runGit(t, repo, "update-ref", ref, "stash@{0}")
	runGit(t, repo, "bundle", "create", savedBundle(filepath.Join(repo, "data"), *saved.SnapshotID), ref)
	runGit(t, repo, "update-ref", "-d", ref)
	runGit(t, repo, "stash", "drop")
	require.Equal(t, "base\n", readFile(t, file))

	result := Rollback(t.Context(), repo, processStore, *saved.SnapshotID)
	require.True(t, result.OK, "%+v", result.Error)
	require.Equal(t, "completed", result.Effect)
	require.Equal(t, "dirty\n", readFile(t, file))
}

func TestRollbackRejectsBundleThatResolvesToAnotherFile(t *testing.T) {
	repo, data := newTestRepo(t), t.TempDir()
	file := filepath.Join(repo, "file.txt")
	require.NoError(t, os.WriteFile(file, []byte("selected\n"), 0o600))
	saved := Snapshot(t.Context(), repo, data)
	require.True(t, saved.OK, "%+v", saved.Error)
	require.NotNil(t, saved.SnapshotID)
	bundle := savedBundle(data, *saved.SnapshotID)
	held := filepath.Join(t.TempDir(), "held.bundle")
	require.NoError(t, os.Rename(bundle, held))
	// The link text of a descriptor for an unlinked file is its old path plus
	// " (deleted)". Put a bundle with the same ref and other contents there.
	ref := "refs/actalog/snapshots/" + *saved.SnapshotID
	runGit(t, repo, "update-ref", "-d", ref)
	runGit(t, repo, "checkout", "--", "file.txt")
	require.NoError(t, os.WriteFile(file, []byte("link text\n"), 0o600))
	runGit(t, repo, "stash", "push", "--message", "other")
	runGit(t, repo, "update-ref", ref, "stash@{0}")
	runGit(t, repo, "bundle", "create", held+" (deleted)", ref)
	runGit(t, repo, "update-ref", "-d", ref)
	runGit(t, repo, "stash", "drop")
	require.Equal(t, "base\n", readFile(t, file))
	//nolint:gosec // Open only the bundle in the temporary test directory.
	open, err := os.Open(held)
	require.NoError(t, err)
	t.Cleanup(func() { require.NoError(t, open.Close()) })
	require.NoError(t, os.Remove(held))
	require.NoError(t, os.Symlink(fmt.Sprintf("/proc/self/fd/%d", open.Fd()), bundle))
	target, err := filepath.EvalSymlinks(bundle)
	require.NoError(t, err)
	require.Equal(t, held+" (deleted)", target)
	lock := lockFile(repo)
	require.NoError(t, os.WriteFile(lock, []byte("held"), 0o600))

	result := Rollback(t.Context(), repo, data, *saved.SnapshotID)
	require.NotNil(t, result.Error)
	require.False(t, result.OK)
	require.Equal(t, "OPERATION_FAILED", result.Error.Code)
	require.Contains(t, result.Error.Message, "resolves to another file")
	require.Equal(t, "none", result.Effect)
	require.Equal(t, saved.SnapshotID, result.SnapshotID)
	require.Equal(t, "written", result.Log)
	require.Equal(t, []recovery.Result{saved, result}, readResultLog(t, data))
	require.Equal(t, "held", readFile(t, lock))
	require.Equal(t, "base\n", readFile(t, file))
}
