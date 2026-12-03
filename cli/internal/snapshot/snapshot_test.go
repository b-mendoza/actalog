package snapshot

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"testing"

	"github.com/stretchr/testify/require"

	"actalog/internal/recovery"
)

func runGit(t *testing.T, path string, args ...string) string {
	t.Helper()
	//nolint:gosec // Arguments address only the temporary test repository.
	command := exec.CommandContext(t.Context(), "git", append([]string{"-C", path}, args...)...)
	output, err := command.CombinedOutput()
	require.NoError(t, err, "%s", output)
	return string(output)
}

func newTestRepo(t *testing.T) string {
	t.Helper()
	t.Setenv("HOME", t.TempDir())
	t.Setenv("GIT_CONFIG_GLOBAL", "/dev/null")
	t.Setenv("GIT_CONFIG_NOSYSTEM", "1")
	path := t.TempDir()
	runGit(t, path, "init", "-b", "main")
	runGit(t, path, "config", "user.name", "Test")
	runGit(t, path, "config", "user.email", "test@example.invalid")
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("base\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, ".gitignore"), []byte("*.secret\n"), 0o600))
	runGit(t, path, "add", ".")
	runGit(t, path, "commit", "-m", "base")
	return path
}

func readFile(t *testing.T, path string) string {
	t.Helper()
	//nolint:gosec // Read only a fixture or log in the temporary test directory.
	data, err := os.ReadFile(path)
	require.NoError(t, err)
	return string(data)
}

const callerID = "0d94f260-179c-4385-a0af-a7dc3d820afa"

func requireRefusal(t *testing.T, result recovery.Result, code string) {
	t.Helper()
	require.False(t, result.OK)
	require.NotNil(t, result.Error)
	require.Equal(t, code, result.Error.Code)
	require.Equal(t, "none", result.Effect)
}

func requireAbsent(t *testing.T, path string) {
	t.Helper()
	_, err := os.Lstat(path)
	require.ErrorIs(t, err, fs.ErrNotExist, "%s", path)
}

func logPath(dataDir string) string { return filepath.Join(dataDir, "git", "log.jsonl") }

func savedBundle(dataDir string, id string) string {
	return filepath.Join(dataDir, "git", "snapshots", id+".bundle")
}

func lockFile(repoPath string) string {
	return filepath.Join(repoPath, ".git", "actalog", "operation.lock")
}

func readResultLog(t *testing.T, dataDir string) []recovery.Result {
	t.Helper()
	var records []recovery.Result
	for line := range strings.Lines(readFile(t, logPath(dataDir))) {
		var result recovery.Result
		require.NoError(t, json.Unmarshal([]byte(line), &result))
		records = append(records, result)
	}
	return records
}

func TestRollbackRejectsUnsafeStoreWithoutLogging(t *testing.T) {
	path := newTestRepo(t)
	store := filepath.Join(path, "local-data")
	result := Rollback(t.Context(), path, store, "nope")
	requireRefusal(t, result, "INVALID_INPUT")
	// The store error takes priority over the snapshot ID error.
	require.Contains(t, result.Error.Message, "ACTALOG_DATA_DIR")
	require.Equal(t, "not_attempted", result.Log)
	require.Nil(t, result.SnapshotID)
	requireAbsent(t, store)
}

func TestSnapshotRoundTripInFreshClone(t *testing.T) {
	path := newTestRepo(t)
	dataDir := t.TempDir()
	tracked := filepath.Join(path, "file.txt")
	require.NoError(t, os.WriteFile(tracked, []byte("foreign\n"), 0o600))
	runGit(t, path, "stash", "push", "-m", "foreign")
	stashes := runGit(t, path, "stash", "list", "--format=%H %gs")
	require.NoError(t, os.WriteFile(tracked, []byte("staged\n"), 0o600))
	runGit(t, path, "add", "file.txt")
	require.NoError(t, os.WriteFile(tracked, []byte("unstaged\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "loose.txt"), []byte("loose\x00bytes\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "keep.secret"), []byte("ignored\r\n"), 0o600))
	staged := runGit(t, path, "diff", "--cached", "--binary")
	status := runGit(t, path, "status", "--porcelain=v1")

	saved := Snapshot(t.Context(), path, dataDir)
	t.Run("snapshot", func(t *testing.T) {
		requireAbsent(t, lockFile(path))
		require.True(t, saved.OK, "%+v", saved.Error)
		require.Nil(t, saved.Error)
		require.Nil(t, saved.Next)
		require.Equal(t, &saved.OperationID, saved.SnapshotID)
		require.Equal(t, "written", saved.Log)
		require.Equal(t, "completed", saved.Effect)
		require.Equal(t, []recovery.Result{saved}, readResultLog(t, dataDir))
		require.FileExists(t, savedBundle(dataDir, saved.OperationID))
		require.Equal(t, staged, runGit(t, path, "diff", "--cached", "--binary"))
		require.Equal(t, status, runGit(t, path, "status", "--porcelain=v1"))
		require.Equal(t, "unstaged\n", readFile(t, tracked))
		require.Equal(t, "loose\x00bytes\n", readFile(t, filepath.Join(path, "loose.txt")))
		require.Equal(t, "ignored\r\n", readFile(t, filepath.Join(path, "keep.secret")))
		require.Equal(t, stashes, runGit(t, path, "stash", "list", "--format=%H %gs"))
	})
	t.Run("rollback", func(t *testing.T) {
		require.NotNil(t, saved.SnapshotID)
		clone := filepath.Join(t.TempDir(), "clone")
		runGit(t, path, "clone", "--no-local", path, clone)
		head := runGit(t, clone, "rev-parse", "HEAD")
		result := Rollback(t.Context(), clone, dataDir, *saved.SnapshotID)
		requireAbsent(t, lockFile(clone))
		require.True(t, result.OK, "%+v", result.Error)
		require.Nil(t, result.Error)
		require.NotNil(t, result.Next)
		require.Equal(t, "inspect_state", result.Next.Action)
		require.Equal(t, saved.SnapshotID, result.SnapshotID)
		require.NotEqual(t, saved.OperationID, result.OperationID)
		require.Equal(t, "written", result.Log)
		require.Equal(t, []recovery.Result{saved, result}, readResultLog(t, dataDir))
		require.Equal(t, "completed", result.Effect)
		require.Equal(t, head, runGit(t, clone, "rev-parse", "HEAD"))
		require.Equal(t, staged, runGit(t, clone, "diff", "--cached", "--binary"))
		require.Equal(t, status, runGit(t, clone, "status", "--porcelain=v1"))
		require.Equal(t, "unstaged\n", readFile(t, filepath.Join(clone, "file.txt")))
		require.Equal(t, "loose\x00bytes\n", readFile(t, filepath.Join(clone, "loose.txt")))
		require.FileExists(t, savedBundle(dataDir, *saved.SnapshotID))
	})
}

func TestSnapshotStoresPrivateBundle(t *testing.T) {
	path := newTestRepo(t)
	dataDir := t.TempDir()
	excludes := filepath.Join(t.TempDir(), "ignore")
	require.NoError(t, os.WriteFile(excludes, []byte("private.txt\n"), 0o600))
	t.Setenv("GIT_CONFIG_GLOBAL", filepath.Join(t.TempDir(), "gitconfig"))
	runGit(t, path, "config", "--global", "core.excludesFile", excludes)
	require.NoError(t, os.WriteFile(filepath.Join(path, "private.txt"), []byte("private\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "loose.txt"), []byte("saved\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "keep.secret"), []byte("ignored\n"), 0o600))
	result := Snapshot(t.Context(), path, dataDir)
	require.Nil(t, result.Error)
	ref := "refs/actalog/snapshots/" + *result.SnapshotID
	bundle := savedBundle(dataDir, *result.SnapshotID)
	heads := strings.Fields(runGit(t, path, "bundle", "list-heads", bundle, ref))
	require.Equal(t, []string{strings.TrimSpace(runGit(t, path, "rev-parse", ref)), ref}, heads)
	require.Equal(t, "loose.txt\n", runGit(t, path, "ls-tree", "-r", "--name-only", ref+"^3"))
	info, err := os.Stat(bundle)
	require.NoError(t, err)
	require.Equal(t, os.FileMode(0o600), info.Mode().Perm())
	entries, err := os.ReadDir(filepath.Dir(bundle))
	require.NoError(t, err)
	require.Len(t, entries, 1)
}

func TestSnapshotRemovesTemporaryBundleWhenGitFails(t *testing.T) {
	repo, data := newTestRepo(t), t.TempDir()
	file := filepath.Join(repo, "file.txt")
	// Packing needs the historical blob, but the stash uses the current tree.
	blob := strings.TrimSpace(runGit(t, repo, "rev-parse", "HEAD:file.txt"))
	require.NoError(t, os.WriteFile(file, []byte("new base\n"), 0o600))
	runGit(t, repo, "commit", "-am", "replace historical blob")
	require.NoError(t, os.Remove(filepath.Join(repo, ".git", "objects", blob[:2], blob[2:])))
	require.NoError(t, os.WriteFile(file, []byte("dirty\n"), 0o600))

	result := Snapshot(t.Context(), repo, data)
	require.False(t, result.OK)
	require.NotNil(t, result.Error)
	require.Equal(t, "OPERATION_FAILED", result.Error.Code)
	require.Contains(t, result.Error.Message, "git bundle create - ")
	require.Equal(t, "partial", result.Effect)
	require.Nil(t, result.SnapshotID)
	require.Equal(t, "written", result.Log)
	require.Equal(t, []recovery.Result{result}, readResultLog(t, data))

	bundle := savedBundle(data, result.OperationID)
	requireAbsent(t, bundle)
	entries, err := os.ReadDir(filepath.Dir(bundle))
	require.NoError(t, err)
	require.Empty(t, entries)
	require.Equal(t, "dirty\n", readFile(t, file))
}

func TestCleanSnapshotDoesNotMoveHead(t *testing.T) {
	path := newTestRepo(t)
	dataDir := filepath.Join(t.TempDir(), "data")
	requireAbsent(t, dataDir)
	before := runGit(t, path, "rev-parse", "HEAD")
	result := Snapshot(t.Context(), path, dataDir)
	require.Nil(t, result.Error)
	require.True(t, result.OK)
	require.Equal(t, "none", result.Effect)
	require.Nil(t, result.SnapshotID)
	require.Nil(t, result.Next)
	require.Equal(t, "written", result.Log)
	requireAbsent(t, filepath.Join(dataDir, "git", "snapshots"))
	require.Equal(t, before, runGit(t, path, "rev-parse", "HEAD"))
	require.Equal(t, []recovery.Result{result}, readResultLog(t, dataDir))
}

func TestRollbackReportsConflictsAfterHeadMoves(t *testing.T) {
	path := newTestRepo(t)
	dataDir := t.TempDir()
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("saved\n"), 0o600))
	saved := Snapshot(t.Context(), path, dataDir)
	require.Nil(t, saved.Error)
	runGit(t, path, "reset", "--hard")
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("new head\n"), 0o600))
	runGit(t, path, "add", ".")
	runGit(t, path, "commit", "-m", "conflict")
	head := runGit(t, path, "rev-parse", "HEAD")
	result := Rollback(t.Context(), path, dataDir, *saved.SnapshotID)
	require.NotNil(t, result.Error)
	require.False(t, result.OK)
	require.Equal(t, "MERGE_CONFLICTS", result.Error.Code)
	require.Equal(t, "partial", result.Effect)
	require.Equal(t, []string{"file.txt"}, result.Conflicts)
	require.Equal(t, "resolve_conflicts", result.Next.Action)
	require.Equal(t, head, runGit(t, path, "rev-parse", "HEAD"))
}

func TestRollbackDoesNotOverwriteLocalChanges(t *testing.T) {
	path := newTestRepo(t)
	dataDir := t.TempDir()
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("saved\n"), 0o600))
	saved := Snapshot(t.Context(), path, dataDir)
	require.Nil(t, saved.Error)
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("local\n"), 0o600))
	before := runGit(t, path, "diff", "--binary")
	result := Rollback(t.Context(), path, dataDir, *saved.SnapshotID)
	requireRefusal(t, result, "LOCAL_CHANGES_WOULD_BE_OVERWRITTEN")
	require.Equal(t, before, runGit(t, path, "diff", "--binary"))
	require.Equal(t, "local\n", readFile(t, filepath.Join(path, "file.txt")))
}

func observeLockedFinish(t *testing.T, lock string) resultFinisher {
	t.Helper()
	return func(storeDir string, result recovery.Result, err error) recovery.Result {
		require.FileExists(t, lock, "the operation must own the lock before the append attempt")
		finished := recovery.Finish(storeDir, result, err)
		require.FileExists(t, lock, "the operation must own the lock after the append attempt")
		require.NoError(t, os.Remove(lock))
		return finished
	}
}

func TestLockOutlivesResultAppend(t *testing.T) {
	t.Run("snapshot", func(t *testing.T) {
		path := newTestRepo(t)
		dataDir := t.TempDir()
		loose := filepath.Join(path, "loose.txt")
		require.NoError(t, os.WriteFile(loose, []byte("saved\n"), 0o600))
		finish := observeLockedFinish(t, lockFile(path))
		saved := finish.snapshot(t.Context(), path, dataDir)
		require.False(t, saved.OK)
		require.NotNil(t, saved.Error)
		require.Equal(t, "OPERATION_FAILED", saved.Error.Code)
		require.Contains(t, saved.Error.Message, "operation.lock")
		require.Equal(t, "completed", saved.Effect)
		require.Equal(t, "written", saved.Log)
		logged := recovery.Result{SchemaVersion: 1, OK: true, Operation: "git.snapshot", OperationID: saved.OperationID, SnapshotID: &saved.OperationID, Effect: "completed", Conflicts: []string{}, Log: "written"}
		require.Equal(t, []recovery.Result{logged}, readResultLog(t, dataDir))
		require.FileExists(t, savedBundle(dataDir, saved.OperationID))
		require.Equal(t, "saved\n", readFile(t, loose))
	})
	t.Run("rollback", func(t *testing.T) {
		path := newTestRepo(t)
		dataDir := t.TempDir()
		loose := filepath.Join(path, "loose.txt")
		require.NoError(t, os.WriteFile(loose, []byte("saved\n"), 0o600))
		saved := Snapshot(t.Context(), path, dataDir)
		require.True(t, saved.OK, "%+v", saved.Error)
		require.NotNil(t, saved.SnapshotID)
		require.NoError(t, os.Remove(loose))
		require.NoError(t, os.Remove(logPath(dataDir)))
		require.NoError(t, os.Mkdir(logPath(dataDir), 0o700))
		finish := observeLockedFinish(t, lockFile(path))
		result := finish.rollback(t.Context(), path, dataDir, *saved.SnapshotID)
		require.False(t, result.OK)
		require.NotNil(t, result.Error)
		require.Equal(t, "LOG_FAILED", result.Error.Code)
		require.Contains(t, result.Error.Message, "local log failed")
		require.Contains(t, result.Error.Message, "operation.lock")
		require.Equal(t, "completed", result.Effect)
		require.Equal(t, "failed", result.Log)
		require.Equal(t, "saved\n", readFile(t, loose))
		require.FileExists(t, savedBundle(dataDir, *saved.SnapshotID))
	})
}

func TestRollbackReportsPartialUntrackedCollision(t *testing.T) {
	path := newTestRepo(t)
	dataDir := t.TempDir()
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("saved\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "loose.txt"), []byte("saved loose\n"), 0o600))
	saved := Snapshot(t.Context(), path, dataDir)
	require.Nil(t, saved.Error)
	runGit(t, path, "reset", "--hard")
	require.NoError(t, os.WriteFile(filepath.Join(path, "loose.txt"), []byte("current loose\n"), 0o600))
	result := Rollback(t.Context(), path, dataDir, *saved.SnapshotID)
	require.NotNil(t, result.Error)
	require.Equal(t, "LOCAL_CHANGES_WOULD_BE_OVERWRITTEN", result.Error.Code)
	require.Equal(t, "partial", result.Effect)
	require.Equal(t, "current loose\n", readFile(t, filepath.Join(path, "loose.txt")))
	require.Equal(t, "saved\n", readFile(t, filepath.Join(path, "file.txt")))
}

func TestRollbackIndexFallbackRetainsUnstagedChange(t *testing.T) {
	path := newTestRepo(t)
	dataDir := t.TempDir()
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("one\ntwo\nthree\nfour\nfive\nsix\nseven\n"), 0o600))
	runGit(t, path, "add", "file.txt")
	runGit(t, path, "commit", "-m", "multiline base")
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("one\nstaged\nthree\nfour\nfive\nsix\nseven\n"), 0o600))
	runGit(t, path, "add", "file.txt")
	saved := Snapshot(t.Context(), path, dataDir)
	require.Nil(t, saved.Error)
	runGit(t, path, "reset", "--hard")
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("one\ntwo\nthree\nmoved\nfive\nsix\nseven\n"), 0o600))
	runGit(t, path, "add", "file.txt")
	runGit(t, path, "commit", "-m", "change nearby patch context")
	result := Rollback(t.Context(), path, dataDir, *saved.SnapshotID)
	require.Nil(t, result.Error)
	require.True(t, result.OK)
	require.Equal(t, "completed", result.Effect)
	require.Contains(t, result.Next.Message, "staged state was not restored")
	require.Equal(t, "one\nstaged\nthree\nmoved\nfive\nsix\nseven\n", readFile(t, filepath.Join(path, "file.txt")))
	require.Empty(t, runGit(t, path, "diff", "--cached"))
}

func TestSnapshotRejectsActiveGitStates(t *testing.T) {
	for _, marker := range []string{"MERGE_HEAD", "rebase-apply", "rebase-merge", "CHERRY_PICK_HEAD", "REVERT_HEAD", "REBASE_HEAD", "sequencer", "BISECT_START", "index.lock"} {
		t.Run(marker, func(t *testing.T) {
			path := newTestRepo(t)
			dataDir := t.TempDir()
			require.NoError(t, os.WriteFile(filepath.Join(path, ".git", marker), []byte("active"), 0o600))
			result := Snapshot(t.Context(), path, dataDir)
			requireRefusal(t, result, "UNSUPPORTED_TARGET")
			require.Equal(t, []recovery.Result{result}, readResultLog(t, dataDir))
			require.NoDirExists(t, filepath.Join(path, ".git", "actalog"))
		})
	}
}

func TestSnapshotRejectsUnbornAndBareRepositories(t *testing.T) {
	t.Run("unborn work tree", func(t *testing.T) {
		t.Setenv("HOME", t.TempDir())
		t.Setenv("GIT_CONFIG_GLOBAL", "/dev/null")
		t.Setenv("GIT_CONFIG_NOSYSTEM", "1")
		path := t.TempDir()
		runGit(t, path, "init", "-b", "main")
		result := Snapshot(t.Context(), path, t.TempDir())
		requireRefusal(t, result, "UNSUPPORTED_TARGET")
	})
	t.Run("populated bare repository", func(t *testing.T) {
		path := newTestRepo(t)
		bare := t.TempDir()
		runGit(t, path, "clone", "--bare", path, bare)
		dataDir := t.TempDir()
		result := Snapshot(t.Context(), bare, dataDir)
		requireRefusal(t, result, "UNSUPPORTED_TARGET")
		require.Equal(t, "not_attempted", result.Log)
		requireAbsent(t, filepath.Join(dataDir, "git"))
	})
}

func TestRollbackKeepsPrimaryErrorWhenLogFails(t *testing.T) {
	path := newTestRepo(t)
	dataDir := t.TempDir()
	require.NoError(t, os.MkdirAll(logPath(dataDir), 0o700))
	result := Rollback(t.Context(), path, dataDir, callerID)
	requireRefusal(t, result, "SNAPSHOT_NOT_FOUND")
	require.Equal(t, "failed", result.Log)
	require.Contains(t, result.Error.Message, "cannot read snapshot "+callerID)
	require.Contains(t, result.Error.Message, "local log failed")
	requireAbsent(t, filepath.Join(dataDir, "git", "snapshots"))
}

func TestBundleReportsMissingRemotePrerequisite(t *testing.T) {
	path := newTestRepo(t)
	dataDir := t.TempDir()
	head := strings.TrimSpace(runGit(t, path, "rev-parse", "HEAD"))
	runGit(t, path, "update-ref", "refs/remotes/origin/main", head)
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("saved\n"), 0o600))
	saved := Snapshot(t.Context(), path, dataDir)
	require.Nil(t, saved.Error)
	other := t.TempDir()
	runGit(t, other, "init", "-b", "main")
	runGit(t, other, "config", "user.name", "Test")
	runGit(t, other, "config", "user.email", "test@example.invalid")
	require.NoError(t, os.WriteFile(filepath.Join(other, "different"), []byte("unrelated\n"), 0o600))
	runGit(t, other, "add", ".")
	runGit(t, other, "commit", "-m", "unrelated history")
	result := Rollback(t.Context(), other, dataDir, *saved.SnapshotID)
	require.NotNil(t, result.Error)
	require.Equal(t, "none", result.Effect)
	require.Contains(t, result.Error.Message, head)
	require.Contains(t, result.Error.Message, "from the remote")
	require.NoFileExists(t, filepath.Join(other, "file.txt"))
}

func TestCaptureWorksWithoutUserIdentity(t *testing.T) {
	path := newTestRepo(t)
	runGit(t, path, "config", "--unset", "user.name")
	runGit(t, path, "config", "--unset", "user.email")
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("saved\n"), 0o600))
	saved := Snapshot(t.Context(), path, t.TempDir())
	require.True(t, saved.OK, "%+v", saved.Error)
	ref := "refs/actalog/snapshots/" + *saved.SnapshotID
	require.Equal(t, "Actalog <actalog@localhost>", strings.TrimSpace(runGit(t, path, "show", "-s", "--format=%an <%ae>", ref)))
}

func TestLocalRefusalCanRestoreUntrackedFiles(t *testing.T) {
	path := newTestRepo(t)
	dataDir := t.TempDir()
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("saved\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "loose.txt"), []byte("saved loose\n"), 0o600))
	saved := Snapshot(t.Context(), path, dataDir)
	require.Nil(t, saved.Error)
	runGit(t, path, "reset", "--hard")
	runGit(t, path, "clean", "-fd")
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("current\n"), 0o600))
	result := Rollback(t.Context(), path, dataDir, *saved.SnapshotID)
	require.NotNil(t, result.Error)
	require.Equal(t, "LOCAL_CHANGES_WOULD_BE_OVERWRITTEN", result.Error.Code)
	require.Equal(t, "partial", result.Effect)
	require.FileExists(t, filepath.Join(path, "loose.txt"))
	require.Equal(t, "current\n", readFile(t, filepath.Join(path, "file.txt")))
}

func TestSnapshotRejectsStoreInsideGitDirectory(t *testing.T) {
	main := newTestRepo(t)
	linked := t.TempDir()
	runGit(t, main, "worktree", "add", "--detach", linked)
	common := strings.TrimSpace(runGit(t, main, "rev-parse", "--path-format=absolute", "--git-common-dir"))
	store := filepath.Join(common, "local-data")
	require.NoError(t, os.WriteFile(filepath.Join(linked, "file.txt"), []byte("saved\n"), 0o600))
	result := Snapshot(t.Context(), linked, store)
	requireRefusal(t, result, "INVALID_INPUT")
	require.Equal(t, "not_attempted", result.Log)
	requireAbsent(t, store)
	require.Empty(t, runGit(t, linked, "stash", "list"))
	require.Equal(t, "saved\n", readFile(t, filepath.Join(linked, "file.txt")))
	requireAbsent(t, filepath.Join(common, "actalog"))
}

func TestRollbackPreservesIgnoredFilesAtStagedPaths(t *testing.T) {
	for _, test := range []struct{ name, staged, ignored string }{
		{"exact path", "added.txt", "added.txt"},
		{"ignored ancestor", "dir/sub/added.txt", "dir"},
		{"ignored descendant", "dir", "dir/secret.txt"},
	} {
		t.Run(test.name, func(t *testing.T) {
			path := newTestRepo(t)
			dataDir := t.TempDir()
			staged := filepath.Join(path, test.staged)
			require.NoError(t, os.MkdirAll(filepath.Dir(staged), 0o700))
			require.NoError(t, os.WriteFile(staged, []byte("snapshot\n"), 0o600))
			runGit(t, path, "add", test.staged)
			saved := Snapshot(t.Context(), path, dataDir)
			require.True(t, saved.OK, "%+v", saved.Error)
			runGit(t, path, "reset", "--hard")
			require.NoError(t, os.WriteFile(filepath.Join(path, ".git", "info", "exclude"), []byte(test.ignored+"\n"), 0o600))
			ignored := filepath.Join(path, test.ignored)
			require.NoError(t, os.MkdirAll(filepath.Dir(ignored), 0o700))
			require.NoError(t, os.WriteFile(ignored, []byte("current ignored\n"), 0o600))

			result := Rollback(t.Context(), path, dataDir, *saved.SnapshotID)
			requireRefusal(t, result, "LOCAL_CHANGES_WOULD_BE_OVERWRITTEN")
			require.Equal(t, "current ignored\n", readFile(t, ignored))
		})
	}
}

func TestRefCreationFailureRestoresCapturedState(t *testing.T) {
	path := newTestRepo(t)
	runGit(t, path, "update-ref", "refs/actalog/snapshots", "HEAD")
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("saved\n"), 0o600))
	before := runGit(t, path, "diff", "--binary")
	result := Snapshot(t.Context(), path, t.TempDir())
	require.NotNil(t, result.Error)
	require.False(t, result.OK)
	require.Equal(t, before, runGit(t, path, "diff", "--binary"))
	require.Equal(t, "none", result.Effect)
	require.Empty(t, runGit(t, path, "stash", "list"))
}

func TestCaptureIgnoresInheritedGitPathOverrides(t *testing.T) {
	path := newTestRepo(t)
	other := newTestRepo(t)
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("selected\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(other, "file.txt"), []byte("other\n"), 0o600))
	runGit(t, other, "add", "file.txt")
	t.Setenv("GIT_DIR", filepath.Join(other, ".git"))
	t.Setenv("GIT_WORK_TREE", other)
	t.Setenv("GIT_INDEX_FILE", filepath.Join(other, ".git", "index"))
	dataDir := t.TempDir()
	result := Snapshot(t.Context(), path, dataDir)
	require.Nil(t, result.Error)
	ref := "refs/actalog/snapshots/" + *result.SnapshotID
	require.Equal(t, "selected\n", runGit(t, path, "--git-dir="+filepath.Join(path, ".git"), "show", ref+":file.txt"))
	require.Equal(t, "other\n", readFile(t, filepath.Join(other, "file.txt")))
}

func TestSnapshotRejectsAutoCRLF(t *testing.T) {
	path := newTestRepo(t)
	runGit(t, path, "config", "core.autocrlf", "true")
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("saved\n"), 0o600))
	result := Snapshot(t.Context(), path, t.TempDir())
	requireRefusal(t, result, "UNSUPPORTED_TARGET")
	require.Equal(t, "saved\n", readFile(t, filepath.Join(path, "file.txt")))
	require.Empty(t, runGit(t, path, "stash", "list"))
}

func TestSnapshotRejectsByteChangingAttributes(t *testing.T) {
	path := newTestRepo(t)
	require.NoError(t, os.WriteFile(filepath.Join(path, ".gitattributes"), []byte("*.txt text eol=crlf\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("saved\n"), 0o600))
	result := Snapshot(t.Context(), path, t.TempDir())
	requireRefusal(t, result, "UNSUPPORTED_TARGET")
	require.Equal(t, "saved\n", readFile(t, filepath.Join(path, "file.txt")))
	require.Empty(t, runGit(t, path, "stash", "list"))
}

func TestRollbackRejectsByteChangingAttributesForAbsentSavedPath(t *testing.T) {
	path := newTestRepo(t)
	dataDir := t.TempDir()
	require.NoError(t, os.WriteFile(filepath.Join(path, "loose.new"), []byte("saved\n"), 0o600))
	saved := Snapshot(t.Context(), path, dataDir)
	require.Nil(t, saved.Error)
	require.NoError(t, os.Remove(filepath.Join(path, "loose.new")))
	require.NoError(t, os.WriteFile(filepath.Join(path, ".gitattributes"), []byte("*.new text eol=crlf\n"), 0o600))
	runGit(t, path, "add", ".gitattributes")
	runGit(t, path, "commit", "-m", "add conversion rule")
	before := runGit(t, path, "status", "--porcelain=v1")
	result := Rollback(t.Context(), path, dataDir, *saved.SnapshotID)
	requireRefusal(t, result, "UNSUPPORTED_TARGET")
	require.Contains(t, result.Error.Message, "loose.new")
	require.Equal(t, before, runGit(t, path, "status", "--porcelain=v1"))
	require.NoFileExists(t, filepath.Join(path, "loose.new"))
}

func TestSnapshotRejectsSpecialFileWithoutReadingIt(t *testing.T) {
	path := newTestRepo(t)
	file := filepath.Join(path, "file.txt")
	require.NoError(t, os.Remove(file))
	//nolint:gosec // mkfifo creates only the named fixture inside this temporary repository.
	output, err := exec.CommandContext(t.Context(), "mkfifo", file).CombinedOutput()
	require.NoError(t, err, "%s", output)
	result := Snapshot(t.Context(), path, t.TempDir())
	require.Contains(t, result.Error.Message, "unsupported file kind")
	require.False(t, result.OK)
	require.Equal(t, "none", result.Effect)
	require.NoFileExists(t, filepath.Join(path, ".git", "actalog", "operation.lock"))
}

func TestSnapshotRejectsDisabledSymlinks(t *testing.T) {
	path := newTestRepo(t)
	require.NoError(t, os.Symlink("file.txt", filepath.Join(path, "link")))
	runGit(t, path, "add", "link")
	runGit(t, path, "commit", "-m", "symlink")
	runGit(t, path, "config", "core.symlinks", "false")
	require.NoError(t, os.Remove(filepath.Join(path, "link")))
	require.NoError(t, os.Symlink("another.txt", filepath.Join(path, "link")))
	result := Snapshot(t.Context(), path, t.TempDir())
	requireRefusal(t, result, "UNSUPPORTED_TARGET")
	target, err := os.Readlink(filepath.Join(path, "link"))
	require.NoError(t, err)
	require.Equal(t, "another.txt", target)
}

func TestLinkedWorktreeUsesCommonOperationLock(t *testing.T) {
	path := newTestRepo(t)
	dataDir := t.TempDir()
	require.NoError(t, os.WriteFile(filepath.Join(path, "loose.txt"), []byte("saved\n"), 0o600))
	saved := Snapshot(t.Context(), path, dataDir)
	require.True(t, saved.OK, "%+v", saved.Error)
	require.NotNil(t, saved.SnapshotID)
	linked := t.TempDir()
	runGit(t, path, "worktree", "add", "--detach", linked)
	require.NoError(t, os.WriteFile(filepath.Join(linked, "fresh.txt"), []byte("fresh\n"), 0o600))
	require.NoError(t, os.WriteFile(lockFile(path), []byte("held"), 0o600))

	capture := Snapshot(t.Context(), linked, dataDir)
	requireRefusal(t, capture, "LOCK_HELD")
	require.Equal(t, "wait_for_lock", capture.Next.Action)
	require.Contains(t, capture.Error.Message, lockFile(path))
	require.Equal(t, "written", capture.Log)
	restored := Rollback(t.Context(), linked, dataDir, *saved.SnapshotID)
	requireRefusal(t, restored, "LOCK_HELD")
	require.Equal(t, "written", restored.Log)
	require.Equal(t, saved.SnapshotID, restored.SnapshotID)

	requireAbsent(t, filepath.Join(linked, "loose.txt"))
	require.Equal(t, "fresh\n", readFile(t, filepath.Join(linked, "fresh.txt")))
	require.Equal(t, "held", readFile(t, lockFile(path)))
	bundles, err := os.ReadDir(filepath.Join(dataDir, "git", "snapshots"))
	require.NoError(t, err)
	require.Len(t, bundles, 1)
	require.Equal(t, []recovery.Result{saved, capture, restored}, readResultLog(t, dataDir))
}

func TestRollbackRejectsRefMismatchWithoutChangingFiles(t *testing.T) {
	path := newTestRepo(t)
	dataDir := t.TempDir()
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("saved\n"), 0o600))
	saved := Snapshot(t.Context(), path, dataDir)
	require.Nil(t, saved.Error)
	runGit(t, path, "update-ref", "refs/actalog/snapshots/"+*saved.SnapshotID, "HEAD")
	before := runGit(t, path, "diff", "--binary")
	result := Rollback(t.Context(), path, dataDir, *saved.SnapshotID)
	requireRefusal(t, result, "OPERATION_FAILED")
	require.Contains(t, result.Error.Message, "does not match the bundle")
	require.Equal(t, before, runGit(t, path, "diff", "--binary"))
	require.Equal(t, "saved\n", readFile(t, filepath.Join(path, "file.txt")))
}

func newDirtyRecoveryRepoAt(t *testing.T, repo string) {
	t.Helper()
	require.NoError(t, os.Rename(newTestRepo(t), repo))
	require.NoError(t, os.WriteFile(filepath.Join(repo, "file.txt"), []byte("dirty\n"), 0o600))
}

func TestSnapshotComparesStoreSpellingByDirectoryIdentity(t *testing.T) {
	base := t.TempDir()
	repo := filepath.Join(base, "Repo")
	newDirtyRecoveryRepoAt(t, repo)
	lower := filepath.Join(base, "repo")
	// On a case-insensitive volume, lower names the work tree.
	// On a case-sensitive volume, it names no directory.
	_, err := os.Stat(lower)
	sameDirectory := err == nil

	result := Snapshot(t.Context(), repo, filepath.Join(lower, "data"))
	require.Equal(t, sameDirectory, !result.OK, "%+v", result.Error)
	require.Equal(t, sameDirectory, result.Log == "not_attempted")
	requireAbsent(t, filepath.Join(repo, "data"))
}

func TestSnapshotRejectsBundleDirectoryAtWorkTree(t *testing.T) {
	data := t.TempDir()
	require.NoError(t, os.Mkdir(filepath.Join(data, "git"), 0o700))
	repo := filepath.Join(data, "git", "snapshots")
	newDirtyRecoveryRepoAt(t, repo)

	result := Snapshot(t.Context(), repo, data)
	requireRefusal(t, result, "INVALID_INPUT")
	require.Equal(t, "not_attempted", result.Log)
	requireAbsent(t, logPath(data))
	requireAbsent(t, filepath.Join(repo, ".git", "actalog"))
	require.Equal(t, " M file.txt\n", runGit(t, repo, "status", "--porcelain=v1"))
}

func TestRollbackRejectsStoreRouteThroughIndirectWorkTreeLink(t *testing.T) {
	base := t.TempDir()
	repo := filepath.Join(base, "repo")
	require.NoError(t, os.Rename(newTestRepo(t), repo))
	in := filepath.Join(repo, "in")
	outside := filepath.Join(base, "outside")
	target := filepath.Join(base, "target")
	for _, dir := range []string{in, outside, filepath.Join(outside, "gate"), target, filepath.Join(target, "data")} {
		require.NoError(t, os.Mkdir(dir, 0o700))
	}
	// The chain link enters the work tree at repo/in before it leaves through repo/gate.
	require.NoError(t, os.Symlink("pivot/../gate", filepath.Join(outside, "chain")))
	require.NoError(t, os.Symlink(in, filepath.Join(outside, "pivot")))
	require.NoError(t, os.Symlink(target, filepath.Join(repo, "gate")))
	data := filepath.Join(outside, "chain", "data")
	routed, err := os.Stat(data)
	require.NoError(t, err)
	direct, err := os.Stat(filepath.Join(target, "data"))
	require.NoError(t, err)
	require.True(t, os.SameFile(routed, direct))

	result := Rollback(t.Context(), repo, data, callerID)
	requireRefusal(t, result, "INVALID_INPUT")
	require.Equal(t, "not_attempted", result.Log)
	require.Equal(t, new(callerID), result.SnapshotID)
	requireAbsent(t, filepath.Join(target, "data", "git"))
	requireAbsent(t, filepath.Join(repo, ".git", "actalog"))
}

func TestSnapshotRejectsRelativeDataDirectory(t *testing.T) {
	base := t.TempDir()
	repo := filepath.Join(base, "repo")
	newDirtyRecoveryRepoAt(t, repo)
	process := filepath.Join(base, "process")
	require.NoError(t, os.Mkdir(process, 0o700))
	t.Chdir(process)

	result := Snapshot(t.Context(), repo, "data")
	requireRefusal(t, result, "INVALID_INPUT")
	require.Equal(t, "not_attempted", result.Log)
	requireAbsent(t, filepath.Join(process, "data"))
	requireAbsent(t, filepath.Join(repo, "data"))
	requireAbsent(t, filepath.Join(repo, ".git", "actalog"))
}

type linkedRollbackStore struct {
	repo, id, before, status, moved string
}

func newLinkedRollbackStore(t *testing.T, data string, entry string) linkedRollbackStore {
	t.Helper()
	repo := filepath.Join(t.TempDir(), "repo")
	newDirtyRecoveryRepoAt(t, repo)
	saved := Snapshot(t.Context(), repo, data)
	require.True(t, saved.OK, "%+v", saved.Error)
	require.NotNil(t, saved.SnapshotID)
	bundle := savedBundle(data, *saved.SnapshotID)
	original, err := os.Lstat(bundle)
	require.NoError(t, err)
	require.True(t, original.Mode().IsRegular())
	runGit(t, repo, "restore", "file.txt")
	before := readFile(t, filepath.Join(repo, "file.txt"))
	require.Equal(t, "base\n", before)
	status := runGit(t, repo, "status", "--porcelain=v1")
	require.Empty(t, status)

	moved := filepath.Join(t.TempDir(), "moved")
	require.NoError(t, os.Rename(entry, moved))
	require.NoError(t, os.Symlink(moved, entry))
	for _, path := range []string{filepath.Clean(data), filepath.Join(data, "git"), filepath.Join(data, "git", "snapshots")} {
		info, statErr := os.Lstat(path)
		require.NoError(t, statErr)
		require.Equal(t, path == entry, info.Mode()&fs.ModeSymlink != 0, "%s", path)
		require.Equal(t, path != entry, info.IsDir(), "%s", path)
	}
	reachable, err := os.Lstat(bundle)
	require.NoError(t, err)
	require.True(t, os.SameFile(original, reachable))
	return linkedRollbackStore{repo: repo, id: *saved.SnapshotID, before: before, status: status, moved: moved}
}

func (fixture linkedRollbackStore) requireRefused(t *testing.T, result recovery.Result, entry string) {
	t.Helper()
	requireRefusal(t, result, "INVALID_INPUT")
	require.Equal(t, "store directory must not be a symlink: "+entry, result.Error.Message)
	require.Equal(t, "not_attempted", result.Log)
	require.Equal(t, &fixture.id, result.SnapshotID)
	require.Equal(t, fixture.before, readFile(t, filepath.Join(fixture.repo, "file.txt")))
	require.Equal(t, fixture.status, runGit(t, fixture.repo, "status", "--porcelain=v1"))
}

func TestGitStoreDirectoryRefusal(t *testing.T) {
	t.Run("rollback_git_symlink", func(t *testing.T) {
		data := t.TempDir()
		entry := filepath.Join(data, "git")
		fixture := newLinkedRollbackStore(t, data, entry)
		log := filepath.Join(fixture.moved, "log.jsonl")
		require.NoError(t, os.Remove(log))
		requireAbsent(t, log)
		result := Rollback(t.Context(), fixture.repo, data, fixture.id)
		fixture.requireRefused(t, result, entry)
		requireAbsent(t, log)
	})

	t.Run("rollback_snapshots_symlink", func(t *testing.T) {
		parent := t.TempDir()
		link := filepath.Join(t.TempDir(), "link")
		require.NoError(t, os.Symlink(parent, link))
		data := link + "/./data"
		entry := filepath.Join(data, "git", "snapshots")
		fixture := newLinkedRollbackStore(t, data, entry)
		log := logPath(filepath.Join(parent, "data"))
		before := readFile(t, log)
		result := Rollback(t.Context(), fixture.repo, data, fixture.id)
		fixture.requireRefused(t, result, entry)
		require.Equal(t, before, readFile(t, log))
	})

	t.Run("rollback_data_symlink", func(t *testing.T) {
		data := filepath.Join(t.TempDir(), "data")
		fixture := newLinkedRollbackStore(t, data, data)
		log := logPath(fixture.moved)
		before := readFile(t, log)
		result := Rollback(t.Context(), fixture.repo, data, fixture.id)
		fixture.requireRefused(t, result, data)
		require.Equal(t, before, readFile(t, log))
	})

	t.Run("rollback_snapshots_file", func(t *testing.T) {
		repo, data := newTestRepo(t), t.TempDir()
		require.NoError(t, os.Mkdir(filepath.Join(data, "git"), 0o700))
		entry := filepath.Join(data, "git", "snapshots")
		require.NoError(t, os.WriteFile(entry, []byte("not a directory"), 0o600))
		requireAbsent(t, logPath(data))
		file := filepath.Join(repo, "file.txt")
		before := readFile(t, file)
		status := runGit(t, repo, "status", "--porcelain=v1")

		result := Rollback(t.Context(), repo, data, callerID)
		requireRefusal(t, result, "INVALID_INPUT")
		require.Equal(t, "not_attempted", result.Log)
		require.Equal(t, new(callerID), result.SnapshotID)
		require.Equal(t, before, readFile(t, file))
		require.Equal(t, status, runGit(t, repo, "status", "--porcelain=v1"))
		requireAbsent(t, logPath(data))
		require.Equal(t, "store directory is not a directory: "+entry, result.Error.Message)
	})
}

func TestSnapshotRejectsDanglingStoreAncestor(t *testing.T) {
	base := t.TempDir()
	repo := filepath.Join(base, "repo")
	newDirtyRecoveryRepoAt(t, repo)
	link, target := filepath.Join(base, "link"), filepath.Join(base, "no-such-target")
	require.NoError(t, os.Symlink(target, link))
	data := filepath.Join(link, "data")
	file := filepath.Join(repo, "file.txt")
	before := readFile(t, file)
	status := runGit(t, repo, "status", "--porcelain=v1")
	common := strings.TrimSpace(runGit(t, repo, "rev-parse", "--path-format=absolute", "--git-common-dir"))

	result := Snapshot(t.Context(), repo, data)
	requireRefusal(t, result, "INVALID_INPUT")
	require.Equal(t, "not_attempted", result.Log)
	require.Nil(t, result.SnapshotID)
	cause, ok := strings.CutPrefix(result.Error.Message, fmt.Sprintf("cannot inspect recovery store directory %q: ", data))
	require.True(t, ok, "%s", result.Error.Message)
	require.Contains(t, cause, "no-such-target")
	require.Equal(t, before, readFile(t, file))
	require.Equal(t, status, runGit(t, repo, "status", "--porcelain=v1"))
	requireAbsent(t, target)
	require.Empty(t, runGit(t, repo, "for-each-ref", "refs/actalog/snapshots"))
	require.Empty(t, runGit(t, repo, "stash", "list"))
	requireAbsent(t, filepath.Join(common, "actalog"))
}

func TestSnapshotRejectsUnsearchableStoreAncestor(t *testing.T) {
	base := t.TempDir()
	repo := filepath.Join(base, "repo")
	newDirtyRecoveryRepoAt(t, repo)
	closed, out := filepath.Join(base, "closed"), filepath.Join(base, "out")
	require.NoError(t, os.Mkdir(closed, 0o700))
	closedInfo, err := os.Stat(closed)
	require.NoError(t, err)
	t.Cleanup(func() { require.NoError(t, os.Chmod(closed, closedInfo.Mode().Perm())) })
	require.NoError(t, os.Chmod(closed, 0o000))
	require.NoError(t, os.Mkdir(out, 0o700))
	link := filepath.Join(base, "link")
	require.NoError(t, os.Symlink("closed/../out", link))
	data := filepath.Join(link, "data")
	file := filepath.Join(repo, "file.txt")
	before := readFile(t, file)
	status := runGit(t, repo, "status", "--porcelain=v1")
	common := strings.TrimSpace(runGit(t, repo, "rev-parse", "--path-format=absolute", "--git-common-dir"))

	_, probeErr := os.Stat(link)
	require.True(t, probeErr == nil || errors.Is(probeErr, syscall.EACCES), "stat link: %v", probeErr)

	result := Snapshot(t.Context(), repo, data)
	if probeErr == nil {
		t.Log("kernel resolved the link; check the completed snapshot")
		require.True(t, result.OK, "%+v", result.Error)
		require.Equal(t, "completed", result.Effect)
		require.Equal(t, "written", result.Log)
		return
	}

	t.Log("kernel denied search through the link; check the early refusal")
	requireRefusal(t, result, "INVALID_INPUT")
	require.Equal(t, "not_attempted", result.Log)
	require.Nil(t, result.SnapshotID)
	cause, ok := strings.CutPrefix(result.Error.Message, fmt.Sprintf("cannot inspect recovery store directory %q: ", data))
	require.True(t, ok, "%s", result.Error.Message)
	require.Contains(t, cause, syscall.EACCES.Error())
	require.Equal(t, before, readFile(t, file))
	require.Equal(t, status, runGit(t, repo, "status", "--porcelain=v1"))
	require.Empty(t, runGit(t, repo, "stash", "list"))
	require.Empty(t, runGit(t, repo, "for-each-ref", "refs/actalog/snapshots"))
	requireAbsent(t, filepath.Join(common, "actalog"))
	requireAbsent(t, filepath.Join(out, "data"))
}

func TestRollbackRejectsStoreAtPathLengthLimit(t *testing.T) {
	parent := t.TempDir()
	// Reduce the next component when it would make the data path too long.
	// Stop when not even a one-byte component fits.
	const componentWidth = 128
	for width := componentWidth; width > 0; {
		next := filepath.Join(parent, strings.Repeat("d", width))
		_, err := os.Lstat(filepath.Join(next, "data"))
		if errors.Is(err, syscall.ENAMETOOLONG) {
			width /= 2
			continue
		}
		require.ErrorIs(t, err, fs.ErrNotExist)
		require.NoError(t, os.Mkdir(next, 0o700))
		parent = next
	}
	data := filepath.Join(parent, "data")
	requireAbsent(t, data)
	_, err := os.Lstat(filepath.Join(data, "git"))
	require.ErrorIs(t, err, syscall.ENAMETOOLONG)

	repo := newTestRepo(t)
	file := filepath.Join(repo, "file.txt")
	before := readFile(t, file)
	result := Rollback(t.Context(), repo, data, callerID)
	requireRefusal(t, result, "INVALID_INPUT")
	require.Equal(t, "not_attempted", result.Log)
	require.Equal(t, new(callerID), result.SnapshotID)
	cause, ok := strings.CutPrefix(result.Error.Message, fmt.Sprintf("cannot inspect recovery store directory %q: ", data))
	require.True(t, ok, "%s", result.Error.Message)
	require.Contains(t, cause, syscall.ENAMETOOLONG.Error())
	requireAbsent(t, data)
	require.Equal(t, before, readFile(t, file))
}

func TestRollbackRejectsDanglingBundleDirectory(t *testing.T) {
	base := t.TempDir()
	repo := filepath.Join(base, "repo")
	require.NoError(t, os.Rename(newTestRepo(t), repo))
	data := filepath.Join(base, "data")
	require.NoError(t, os.MkdirAll(filepath.Join(data, "git"), 0o700))
	missing := filepath.Join(base, "no-such-target")
	require.NoError(t, os.Symlink(missing, filepath.Join(data, "git", "snapshots")))

	result := Rollback(t.Context(), repo, base+"/./data", callerID)
	requireRefusal(t, result, "INVALID_INPUT")
	require.Equal(t, "not_attempted", result.Log)
	require.Equal(t, new(callerID), result.SnapshotID)
	requireAbsent(t, missing)
	requireAbsent(t, logPath(data))
	requireAbsent(t, filepath.Join(repo, ".git", "actalog"))
}

func TestSnapshotFortySymlinkHopsFollowKernelLimit(t *testing.T) {
	base, baseErr := filepath.EvalSymlinks(t.TempDir())
	require.NoError(t, baseErr)
	realDir := filepath.Join(base, "real")
	require.NoError(t, os.Mkdir(realDir, 0o700))
	target := "real"
	for hop := 1; hop <= 40; hop++ {
		link := fmt.Sprintf("l%d", hop)
		require.NoError(t, os.Symlink(target, filepath.Join(base, link)))
		target = link
	}
	data := filepath.Join(base, target, "data")
	repo := filepath.Join(filepath.Dir(realDir), "repo")
	newDirtyRecoveryRepoAt(t, repo)
	_, probeErr := os.Stat(filepath.Dir(data))
	if probeErr != nil {
		require.ErrorIs(t, probeErr, syscall.ELOOP)
	}

	result := Snapshot(t.Context(), repo, data)
	if probeErr == nil {
		t.Log("kernel resolved 40 hops; check the completed snapshot")
		require.True(t, result.OK, "%+v", result.Error)
		require.Equal(t, "completed", result.Effect)
		require.Equal(t, "written", result.Log)
		require.NotNil(t, result.SnapshotID)
		info, err := os.Lstat(savedBundle(filepath.Join(realDir, "data"), *result.SnapshotID))
		require.NoError(t, err)
		require.True(t, info.Mode().IsRegular())
		return
	}

	t.Log("kernel refused 40 hops; check the early refusal")
	requireRefusal(t, result, "INVALID_INPUT")
	require.Equal(t, "not_attempted", result.Log)
	require.Nil(t, result.SnapshotID)
	cause, ok := strings.CutPrefix(result.Error.Message, fmt.Sprintf("cannot inspect recovery store directory %q: ", data))
	require.True(t, ok, "%s", result.Error.Message)
	require.Contains(t, cause, syscall.ELOOP.Error())
	entries, err := os.ReadDir(realDir)
	require.NoError(t, err)
	require.Empty(t, entries)
	requireAbsent(t, filepath.Join(repo, ".git", "actalog"))
	require.Empty(t, runGit(t, repo, "for-each-ref", "refs/actalog/snapshots"))
	require.Empty(t, runGit(t, repo, "stash", "list"))
	require.Equal(t, "dirty\n", readFile(t, filepath.Join(repo, "file.txt")))
}

func TestSnapshotUsesKernelParentOfPivot(t *testing.T) {
	base := t.TempDir()
	repo := filepath.Join(base, "repo")
	newDirtyRecoveryRepoAt(t, repo)
	physical := filepath.Join(base, "physical")
	lexical := filepath.Join(base, "out")
	out := filepath.Join(physical, "out")
	require.NoError(t, os.MkdirAll(filepath.Join(physical, "inner"), 0o700))
	require.NoError(t, os.Mkdir(out, 0o700))
	require.NoError(t, os.Mkdir(lexical, 0o700))
	require.NoError(t, os.Symlink("physical/inner", filepath.Join(base, "pivot")))
	link := filepath.Join(base, "link")
	require.NoError(t, os.Symlink("pivot/../out", link))
	outInfo, err := os.Stat(out)
	require.NoError(t, err)
	linkInfo, err := os.Stat(link)
	require.NoError(t, err)
	require.True(t, os.SameFile(outInfo, linkInfo))

	result := Snapshot(t.Context(), repo, filepath.Join(link, "data"))
	require.True(t, result.OK, "%+v", result.Error)
	require.Equal(t, "completed", result.Effect)
	require.Equal(t, "written", result.Log)
	require.NotNil(t, result.SnapshotID)
	data := filepath.Join(out, "data")
	require.FileExists(t, savedBundle(data, *result.SnapshotID))
	require.Equal(t, []recovery.Result{result}, readResultLog(t, data))
	requireAbsent(t, filepath.Join(lexical, "data"))
}

func TestSnapshotRejectsStoreSymlinkCycle(t *testing.T) {
	base := t.TempDir()
	repo := filepath.Join(base, "repo")
	newDirtyRecoveryRepoAt(t, repo)
	loop := filepath.Join(base, "loop")
	require.NoError(t, os.Mkdir(loop, 0o700))
	require.NoError(t, os.Symlink("b", filepath.Join(loop, "a")))
	require.NoError(t, os.Symlink("a", filepath.Join(loop, "b")))

	result := Snapshot(t.Context(), repo, filepath.Join(loop, "a", "data"))
	requireRefusal(t, result, "INVALID_INPUT")
	require.Equal(t, "not_attempted", result.Log)
	requireAbsent(t, filepath.Join(repo, ".git", "actalog"))
}

func TestSnapshotUsesStoreBelowExternalLink(t *testing.T) {
	base := t.TempDir()
	repo := filepath.Join(base, "repo")
	newDirtyRecoveryRepoAt(t, repo)
	realDir := filepath.Join(base, "real")
	require.NoError(t, os.Mkdir(realDir, 0o700))
	link := filepath.Join(base, "link")
	require.NoError(t, os.Symlink("real", link))

	store := filepath.Join(link, "new", "data")
	result := Snapshot(t.Context(), repo, store)
	require.True(t, result.OK, "%+v", result.Error)
	require.Equal(t, "completed", result.Effect)
	require.NotNil(t, result.SnapshotID)
	data := filepath.Join(realDir, "new", "data")
	require.FileExists(t, savedBundle(data, *result.SnapshotID))
	require.Equal(t, []recovery.Result{result}, readResultLog(t, data))
	runGit(t, repo, "restore", "file.txt")
	require.Empty(t, runGit(t, repo, "status", "--porcelain=v1"))
	restored := Rollback(t.Context(), repo, store, *result.SnapshotID)
	require.True(t, restored.OK, "%+v", restored.Error)
	require.Equal(t, "completed", restored.Effect)
	require.Equal(t, "written", restored.Log)
	require.Equal(t, result.SnapshotID, restored.SnapshotID)
	require.Equal(t, "dirty\n", readFile(t, filepath.Join(repo, "file.txt")))
	require.Equal(t, []recovery.Result{result, restored}, readResultLog(t, data))
}
