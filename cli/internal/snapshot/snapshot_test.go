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

func requireBlockedLog(t *testing.T, dataDir string) {
	t.Helper()
	info, err := os.Lstat(logPath(dataDir))
	require.NoError(t, err)
	require.True(t, info.IsDir())
	entries, err := os.ReadDir(logPath(dataDir))
	require.NoError(t, err)
	require.Empty(t, entries)
}

func TestRollbackRejectsUnsafeStoreWithoutLogging(t *testing.T) {
	for _, test := range []struct {
		id   string
		want *string
	}{
		{id: "nope"}, {id: callerID, want: new(callerID)},
	} {
		t.Run(test.id, func(t *testing.T) {
			path := newTestRepo(t)
			store := filepath.Join(path, "local-data")
			file := filepath.Join(path, "file.txt")
			require.NoError(t, os.WriteFile(file, []byte("local edit\n"), 0o600))
			result := Rollback(t.Context(), path, store, test.id)
			requireRefusal(t, result, "INVALID_INPUT")
			require.Equal(t, overlapMessage, result.Error.Message)
			require.Equal(t, "not_attempted", result.Log)
			require.Equal(t, test.want, result.SnapshotID)
			requireAbsent(t, store)
			require.Equal(t, "local edit\n", readFile(t, file))
		})
	}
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
	dataDir := t.TempDir()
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

func requireCompletedLogFailure(t *testing.T, result recovery.Result) {
	t.Helper()
	require.False(t, result.OK)
	require.NotNil(t, result.Error)
	require.Equal(t, "LOG_FAILED", result.Error.Code)
	require.Contains(t, result.Error.Message, "local log failed")
	require.Contains(t, result.Error.Message, "log.jsonl")
	require.Equal(t, "completed", result.Effect)
	require.Equal(t, "failed", result.Log)
}

func TestLogFailureKeepsCompletedWork(t *testing.T) {
	path := newTestRepo(t)
	dataDir := t.TempDir()
	require.NoError(t, os.MkdirAll(logPath(dataDir), 0o700))
	loose := filepath.Join(path, "loose.txt")
	require.NoError(t, os.WriteFile(loose, []byte("saved\n"), 0o600))

	saved := Snapshot(t.Context(), path, dataDir)
	t.Run("snapshot", func(t *testing.T) {
		requireCompletedLogFailure(t, saved)
		require.FileExists(t, savedBundle(dataDir, saved.OperationID))
		require.Equal(t, "saved\n", readFile(t, loose))
		requireBlockedLog(t, dataDir)
	})
	t.Run("rollback", func(t *testing.T) {
		require.NotNil(t, saved.SnapshotID)
		require.NoError(t, os.Remove(loose))
		result := Rollback(t.Context(), path, dataDir, *saved.SnapshotID)
		requireCompletedLogFailure(t, result)
		require.NotEqual(t, saved.OperationID, result.OperationID)
		require.Equal(t, "saved\n", readFile(t, loose))
		require.FileExists(t, savedBundle(dataDir, *saved.SnapshotID))
		requireBlockedLog(t, dataDir)
	})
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
		requireCompletedLogFailure(t, result)
		require.Contains(t, result.Error.Message, "operation.lock")
		require.Equal(t, "saved\n", readFile(t, loose))
		require.FileExists(t, savedBundle(dataDir, *saved.SnapshotID))
		requireBlockedLog(t, dataDir)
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
	for _, marker := range []string{"MERGE_HEAD", "rebase-apply", "rebase-merge", "CHERRY_PICK_HEAD", "REVERT_HEAD", "BISECT_START", "index.lock"} {
		t.Run(marker, func(t *testing.T) {
			path := newTestRepo(t)
			require.NoError(t, os.WriteFile(filepath.Join(path, ".git", marker), []byte("active"), 0o600))
			result := Snapshot(t.Context(), path, t.TempDir())
			requireRefusal(t, result, "UNSUPPORTED_TARGET")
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
	require.Contains(t, result.Error.Message, savedBundle(dataDir, callerID))
	require.Contains(t, result.Error.Message, "local log failed")
	require.Contains(t, result.Error.Message, "log.jsonl")
	require.NotNil(t, result.Next)
	require.Contains(t, result.Next.Message, "cannot read snapshot "+callerID)
	requireBlockedLog(t, dataDir)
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
	require.Equal(t, overlapMessage, result.Error.Message)
	require.Equal(t, "not_attempted", result.Log)
	requireAbsent(t, store)
	require.Empty(t, runGit(t, linked, "stash", "list"))
	require.Equal(t, "saved\n", readFile(t, filepath.Join(linked, "file.txt")))
	requireAbsent(t, filepath.Join(common, "actalog"))
}

func TestRollbackPreservesIgnoredFileAtSavedUntrackedPath(t *testing.T) {
	path := newTestRepo(t)
	dataDir := t.TempDir()
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("saved\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "loose.txt"), []byte("saved loose\n"), 0o600))
	saved := Snapshot(t.Context(), path, dataDir)
	require.Nil(t, saved.Error)
	runGit(t, path, "reset", "--hard")
	require.NoError(t, os.Remove(filepath.Join(path, "loose.txt")))
	require.NoError(t, os.WriteFile(filepath.Join(path, ".git", "info", "exclude"), []byte("loose.txt\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "loose.txt"), []byte("current ignored\n"), 0o600))
	before := runGit(t, path, "status", "--porcelain=v1")
	result := Rollback(t.Context(), path, dataDir, *saved.SnapshotID)
	requireRefusal(t, result, "LOCAL_CHANGES_WOULD_BE_OVERWRITTEN")
	require.Equal(t, before, runGit(t, path, "status", "--porcelain=v1"))
	require.Equal(t, "base\n", readFile(t, filepath.Join(path, "file.txt")))
	require.Equal(t, "current ignored\n", readFile(t, filepath.Join(path, "loose.txt")))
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

func TestSnapshotRejectsStoreInsideWorkTree(t *testing.T) {
	for _, test := range []struct{ name, child string }{
		{"symlink", ""},
		{"missing child of symlink", "child"},
	} {
		t.Run(test.name, func(t *testing.T) {
			path := newTestRepo(t)
			dir := filepath.Join(path, "data")
			require.NoError(t, os.Mkdir(dir, 0o700))
			alias := filepath.Join(t.TempDir(), "alias")
			require.NoError(t, os.Symlink(dir, alias))
			result := Snapshot(t.Context(), path, filepath.Join(alias, test.child))
			requireRefusal(t, result, "INVALID_INPUT")
			require.Equal(t, "not_attempted", result.Log)
			entries, err := os.ReadDir(dir)
			require.NoError(t, err)
			require.Empty(t, entries)
		})
	}
}

func TestSnapshotRejectsByteChangingGitSettings(t *testing.T) {
	for _, setting := range []string{"autocrlf", "attributes"} {
		t.Run(setting, func(t *testing.T) {
			path := newTestRepo(t)
			if setting == "autocrlf" {
				runGit(t, path, "config", "core.autocrlf", "true")
			} else {
				require.NoError(t, os.WriteFile(filepath.Join(path, ".gitattributes"), []byte("*.txt text eol=crlf\n"), 0o600))
			}
			require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("saved\n"), 0o600))
			result := Snapshot(t.Context(), path, t.TempDir())
			requireRefusal(t, result, "UNSUPPORTED_TARGET")
			require.Equal(t, "saved\n", readFile(t, filepath.Join(path, "file.txt")))
			require.Empty(t, runGit(t, path, "stash", "list"))
		})
	}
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

func requireSameDirectory(t *testing.T, left string, right string) {
	t.Helper()
	a, err := os.Stat(left)
	require.NoError(t, err)
	b, err := os.Stat(right)
	require.NoError(t, err)
	require.True(t, os.SameFile(a, b), "%s and %s", left, right)
}

func requireNoRecoveryFiles(t *testing.T, root string) {
	t.Helper()
	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		require.NotEqual(t, "log.jsonl", entry.Name(), "%s", path)
		require.False(t, strings.HasPrefix(entry.Name(), ".bundle-"), "%s", path)
		require.False(t, strings.HasSuffix(entry.Name(), ".bundle"), "%s", path)
		return nil
	})
	require.NoError(t, err)
}

func requireStoreLinkTarget(t *testing.T, link string, want string) {
	t.Helper()
	target, err := os.Readlink(link)
	require.NoError(t, err)
	require.Equal(t, want, target)
}

const overlapMessage = "the paths to ACTALOG_DATA_DIR, its git directory, and its git/snapshots directory must not enter the work tree or the common Git directory"

func TestGitRecoveryRejectsOverlappingDestinations(t *testing.T) {
	t.Run("log-store-at-work-tree/snapshot", func(t *testing.T) {
		data := t.TempDir()
		repo := filepath.Join(data, "git")
		newDirtyRecoveryRepoAt(t, repo)
		requireAbsent(t, logPath(data))
		requireAbsent(t, filepath.Join(repo, "snapshots"))
		requireAbsent(t, filepath.Join(repo, ".git", "actalog"))

		result := Snapshot(t.Context(), repo, data)
		requireRefusal(t, result, "INVALID_INPUT")
		require.Equal(t, overlapMessage, result.Error.Message)
		require.Equal(t, "not_attempted", result.Log)
		require.Nil(t, result.SnapshotID)

		requireAbsent(t, logPath(data))
		requireAbsent(t, filepath.Join(repo, "snapshots"))
		requireAbsent(t, filepath.Join(repo, ".git", "actalog"))
		require.Equal(t, "dirty\n", readFile(t, filepath.Join(repo, "file.txt")))
		require.Empty(t, runGit(t, repo, "stash", "list"))
	})
	t.Run("log-store-at-work-tree/rollback", func(t *testing.T) {
		data := t.TempDir()
		repo := filepath.Join(data, "git")
		newDirtyRecoveryRepoAt(t, repo)
		requireAbsent(t, logPath(data))
		requireAbsent(t, filepath.Join(repo, "snapshots"))
		requireAbsent(t, filepath.Join(repo, ".git", "actalog"))

		result := Rollback(t.Context(), repo, data, callerID)
		requireRefusal(t, result, "INVALID_INPUT")
		require.Equal(t, overlapMessage, result.Error.Message)
		require.Equal(t, "not_attempted", result.Log)
		require.Equal(t, new(callerID), result.SnapshotID)

		requireAbsent(t, logPath(data))
		requireAbsent(t, filepath.Join(repo, "snapshots"))
		requireAbsent(t, filepath.Join(repo, ".git", "actalog"))
		require.Equal(t, "dirty\n", readFile(t, filepath.Join(repo, "file.txt")))
	})
	t.Run("case-alias/snapshot", func(t *testing.T) {
		base := t.TempDir()
		repo := filepath.Join(base, "Repo")
		lower := filepath.Join(base, "repo")
		data := filepath.Join(lower, "data")
		newDirtyRecoveryRepoAt(t, repo)
		outcome := caseAliasOutcome(t, repo, lower)
		t.Run(outcome, func(t *testing.T) {
			requireAbsent(t, data)
			requireAbsent(t, filepath.Join(repo, ".git", "actalog"))
			if outcome == "same_directory_refused" {
				result := Snapshot(t.Context(), repo, data)
				requireRefusal(t, result, "INVALID_INPUT")
				require.Equal(t, overlapMessage, result.Error.Message)
				require.Equal(t, "not_attempted", result.Log)
				require.Nil(t, result.SnapshotID)
				requireAbsent(t, data)
				requireAbsent(t, filepath.Join(repo, ".git", "actalog"))
				require.Equal(t, "dirty\n", readFile(t, filepath.Join(repo, "file.txt")))
				require.Empty(t, runGit(t, repo, "stash", "list"))
				return
			}
			result := Snapshot(t.Context(), repo, data)
			require.True(t, result.OK, "%+v", result.Error)
			require.NotNil(t, result.SnapshotID)
			require.Equal(t, "written", result.Log)
			require.FileExists(t, savedBundle(data, *result.SnapshotID))
			require.Equal(t, []recovery.Result{result}, readResultLog(t, data))
			requireNoRecoveryFiles(t, repo)
		})
	})
	t.Run("case-alias/rollback", func(t *testing.T) {
		base := t.TempDir()
		repo := filepath.Join(base, "Repo")
		lower := filepath.Join(base, "repo")
		data := filepath.Join(lower, "data")
		newDirtyRecoveryRepoAt(t, repo)
		outcome := caseAliasOutcome(t, repo, lower)
		t.Run(outcome, func(t *testing.T) {
			requireAbsent(t, data)
			requireAbsent(t, filepath.Join(repo, ".git", "actalog"))
			if outcome == "same_directory_refused" {
				result := Rollback(t.Context(), repo, data, callerID)
				requireRefusal(t, result, "INVALID_INPUT")
				require.Equal(t, overlapMessage, result.Error.Message)
				require.Equal(t, "not_attempted", result.Log)
				require.Equal(t, new(callerID), result.SnapshotID)
				requireAbsent(t, data)
				requireAbsent(t, filepath.Join(repo, ".git", "actalog"))
				require.Equal(t, "dirty\n", readFile(t, filepath.Join(repo, "file.txt")))
				return
			}
			result := Rollback(t.Context(), repo, data, callerID)
			require.False(t, result.OK)
			require.NotNil(t, result.Error)
			require.Equal(t, "SNAPSHOT_NOT_FOUND", result.Error.Code)
			require.Equal(t, "written", result.Log)
			require.Equal(t, []recovery.Result{result}, readResultLog(t, data))
			requireNoRecoveryFiles(t, repo)
		})
	})
}

func caseAliasOutcome(t *testing.T, repo string, lower string) string {
	t.Helper()
	upperInfo, err := os.Stat(repo)
	require.NoError(t, err)
	lowerInfo, err := os.Stat(lower)
	if errors.Is(err, fs.ErrNotExist) {
		return "distinct_directory_used"
	}
	require.NoError(t, err)
	if os.SameFile(upperInfo, lowerInfo) {
		return "same_directory_refused"
	}
	return "distinct_directory_used"
}

func TestSnapshotRejectsBundleDirectoryAtWorkTree(t *testing.T) {
	data := t.TempDir()
	git := filepath.Join(data, "git")
	require.NoError(t, os.Mkdir(git, 0o700))
	repo := filepath.Join(git, "snapshots")
	newDirtyRecoveryRepoAt(t, repo)
	requireAbsent(t, logPath(data))
	requireAbsent(t, filepath.Join(repo, ".git", "actalog"))
	requireNoRecoveryFiles(t, repo)

	result := Snapshot(t.Context(), repo, data)
	requireRefusal(t, result, "INVALID_INPUT")
	require.Equal(t, overlapMessage, result.Error.Message)
	require.Equal(t, "not_attempted", result.Log)
	require.Nil(t, result.SnapshotID)

	requireAbsent(t, logPath(data))
	requireAbsent(t, filepath.Join(repo, ".git", "actalog"))
	require.DirExists(t, repo)
	requireNoRecoveryFiles(t, repo)
	require.Equal(t, "dirty\n", readFile(t, filepath.Join(repo, "file.txt")))
	require.Empty(t, runGit(t, repo, "stash", "list"))
}

func TestSnapshotRejectsLogStoreAtCommonGitDirectory(t *testing.T) {
	base := t.TempDir()
	repo := filepath.Join(base, "work-tree")
	require.NoError(t, os.Rename(newTestRepo(t), repo))
	data := filepath.Join(base, "data")
	require.NoError(t, os.Mkdir(data, 0o700))
	common := filepath.Join(data, "git")
	runGit(t, repo, "init", "-q", "--separate-git-dir", common)
	info, err := os.Lstat(filepath.Join(repo, ".git"))
	require.NoError(t, err)
	require.True(t, info.Mode().IsRegular())
	requireSameDirectory(t, common, strings.TrimSpace(runGit(t, repo, "rev-parse", "--path-format=absolute", "--git-common-dir")))
	requireSameDirectory(t, repo, strings.TrimSpace(runGit(t, repo, "rev-parse", "--show-toplevel")))
	file := filepath.Join(repo, "file.txt")
	require.NoError(t, os.WriteFile(file, []byte("dirty\n"), 0o600))
	requireAbsent(t, logPath(data))
	requireAbsent(t, filepath.Join(common, "snapshots"))
	requireAbsent(t, filepath.Join(common, "actalog"))

	result := Snapshot(t.Context(), repo, data)
	requireRefusal(t, result, "INVALID_INPUT")
	require.Equal(t, overlapMessage, result.Error.Message)
	require.Equal(t, "not_attempted", result.Log)
	require.Nil(t, result.SnapshotID)

	requireAbsent(t, logPath(data))
	requireAbsent(t, filepath.Join(common, "snapshots"))
	requireAbsent(t, filepath.Join(common, "actalog"))
	requireNoRecoveryFiles(t, repo)
	require.Equal(t, "dirty\n", readFile(t, file))
	require.Empty(t, runGit(t, repo, "stash", "list"))
}

func newRecoveryRouteRepo(t *testing.T, repo string, dirs []string, links map[string]string) {
	t.Helper()
	require.NoError(t, os.Rename(newTestRepo(t), repo))
	for _, dir := range dirs {
		require.NoError(t, os.Mkdir(dir, 0o700))
	}
	for link, target := range links {
		require.NoError(t, os.Symlink(target, link))
	}
}

func TestRollbackRejectsStoreRouteThroughTrackedWorkTreeLink(t *testing.T) {
	base := t.TempDir()
	var (
		repo = filepath.Join(base, "repo")
		out  = filepath.Join(base, "out")
		data = filepath.Join(out, "data")
		in   = filepath.Join(repo, "in")
		gate = filepath.Join(repo, "gate")
	)
	newRecoveryRouteRepo(t, repo, []string{out, data, in}, map[string]string{gate: out})
	runGit(t, repo, "add", "gate")
	runGit(t, repo, "commit", "-m", "gate")
	require.Equal(t, "120000\n", runGit(t, repo, "ls-tree", "--format=%(objectmode)", "HEAD", "gate"))
	require.Equal(t, out, runGit(t, repo, "cat-file", "blob", "HEAD:gate"))

	require.NoError(t, os.Remove(gate))
	require.NoError(t, os.Symlink(in, gate))
	saved := Snapshot(t.Context(), repo, data)
	require.True(t, saved.OK, "%+v", saved.Error)
	require.Equal(t, "written", saved.Log)
	require.NotNil(t, saved.SnapshotID)
	require.Equal(t, []recovery.Result{saved}, readResultLog(t, data))
	require.Equal(t, in, runGit(t, repo, "cat-file", "blob", "refs/actalog/snapshots/"+*saved.SnapshotID+":gate"))

	runGit(t, repo, "restore", "--", "gate")
	// Capture uses a native stash, which removes an empty untracked directory.
	require.NoError(t, os.MkdirAll(in, 0o700))
	requireStoreLinkTarget(t, gate, out)
	requireSameDirectory(t, filepath.Join(gate, "data"), data)
	requireSameDirectory(t, filepath.Join(gate, "data", "git"), filepath.Join(data, "git"))
	requireSameDirectory(t, filepath.Join(gate, "data", "git", "snapshots"), filepath.Join(data, "git", "snapshots"))
	log := readFile(t, logPath(data))
	bundle := readFile(t, savedBundle(data, *saved.SnapshotID))
	requireAbsent(t, filepath.Join(in, "data"))
	requireAbsent(t, lockFile(repo))

	result := Rollback(t.Context(), repo, filepath.Join(gate, "data"), *saved.SnapshotID)
	requireRefusal(t, result, "INVALID_INPUT")
	require.Equal(t, overlapMessage, result.Error.Message)
	require.Equal(t, "not_attempted", result.Log)
	require.Equal(t, saved.SnapshotID, result.SnapshotID)

	requireStoreLinkTarget(t, gate, out)
	require.Equal(t, "base\n", readFile(t, filepath.Join(repo, "file.txt")))
	require.Equal(t, log, readFile(t, logPath(data)))
	require.Equal(t, bundle, readFile(t, savedBundle(data, *saved.SnapshotID)))
	bundles, err := os.ReadDir(filepath.Join(data, "git", "snapshots"))
	require.NoError(t, err)
	require.Len(t, bundles, 1)
	requireAbsent(t, filepath.Join(in, "data"))
	requireAbsent(t, lockFile(repo))
}

func TestRollbackRejectsStoreRouteThroughIndirectWorkTreeLink(t *testing.T) {
	base := t.TempDir()
	repo := filepath.Join(base, "repo")
	in := filepath.Join(repo, "in")
	gate := filepath.Join(repo, "gate")
	outside := filepath.Join(base, "outside")
	control := filepath.Join(outside, "gate")
	chain := filepath.Join(outside, "chain")
	pivot := filepath.Join(outside, "pivot")
	target := filepath.Join(base, "target")
	newRecoveryRouteRepo(t, repo, []string{in, outside, control, target, filepath.Join(target, "data")}, map[string]string{
		chain: "pivot/../gate",
		pivot: in,
		gate:  target,
	})
	data := filepath.Join(chain, "data")
	requireSameDirectory(t, data, filepath.Join(target, "data"))

	result := Rollback(t.Context(), repo, data, callerID)
	requireRefusal(t, result, "INVALID_INPUT")
	require.Equal(t, overlapMessage, result.Error.Message)
	require.Equal(t, "not_attempted", result.Log)
	require.Equal(t, new(callerID), result.SnapshotID)

	requireStoreLinkTarget(t, chain, "pivot/../gate")
	requireStoreLinkTarget(t, pivot, in)
	requireStoreLinkTarget(t, gate, target)
	require.Equal(t, "base\n", readFile(t, filepath.Join(repo, "file.txt")))
	requireAbsent(t, filepath.Join(target, "data", "git"))
	requireAbsent(t, filepath.Join(control, "data"))
	requireAbsent(t, filepath.Join(repo, ".git", "actalog"))
	requireNoRecoveryFiles(t, repo)
}

func TestSnapshotRejectsRelativeDataDirectory(t *testing.T) {
	base := t.TempDir()
	repo := filepath.Join(base, "repo")
	newDirtyRecoveryRepoAt(t, repo)
	process := filepath.Join(base, "process")
	require.NoError(t, os.Mkdir(process, 0o700))
	t.Chdir(process)
	requireAbsent(t, filepath.Join(process, "data"))
	requireAbsent(t, filepath.Join(repo, "data"))
	requireAbsent(t, filepath.Join(repo, ".git", "actalog"))

	result := Snapshot(t.Context(), repo, "data")
	requireRefusal(t, result, "INVALID_INPUT")
	require.Equal(t, "not_attempted", result.Log)
	require.Nil(t, result.SnapshotID)
	require.Equal(t, "ACTALOG_DATA_DIR must be an absolute path", result.Error.Message)

	requireAbsent(t, filepath.Join(process, "data"))
	requireAbsent(t, filepath.Join(repo, "data"))
	requireAbsent(t, filepath.Join(repo, ".git", "actalog"))
	require.Equal(t, "dirty\n", readFile(t, filepath.Join(repo, "file.txt")))
	require.Empty(t, runGit(t, repo, "stash", "list"))
}

func TestRollbackRejectsDanglingBundleDirectory(t *testing.T) {
	base := t.TempDir()
	repo := filepath.Join(base, "repo")
	require.NoError(t, os.Rename(newTestRepo(t), repo))
	data := filepath.Join(base, "data")
	require.NoError(t, os.MkdirAll(filepath.Join(data, "git"), 0o700))
	bundles := filepath.Join(data, "git", "snapshots")
	missing := filepath.Join(base, "no-such-target")
	require.NoError(t, os.Symlink(missing, bundles))
	info, err := os.Lstat(bundles)
	require.NoError(t, err)
	require.NotZero(t, info.Mode()&fs.ModeSymlink)
	_, err = os.Lstat(missing)
	require.ErrorIs(t, err, fs.ErrNotExist)
	var missingErr *fs.PathError
	require.ErrorAs(t, err, &missingErr)

	result := Rollback(t.Context(), repo, base+"/./data", callerID)
	requireRefusal(t, result, "INVALID_INPUT")
	require.Equal(t, "not_attempted", result.Log)
	require.Equal(t, new(callerID), result.SnapshotID)
	cause, ok := strings.CutPrefix(result.Error.Message, fmt.Sprintf("cannot inspect recovery store directory %q: ", bundles))
	require.True(t, ok, "%s", result.Error.Message)
	require.Contains(t, cause, "no-such-target")
	require.Contains(t, cause, missingErr.Err.Error())

	requireStoreLinkTarget(t, bundles, missing)
	requireAbsent(t, missing)
	requireAbsent(t, logPath(data))
	requireAbsent(t, filepath.Join(repo, ".git", "actalog"))
	requireNoRecoveryFiles(t, repo)
	require.Equal(t, "base\n", readFile(t, filepath.Join(repo, "file.txt")))
}

func newStoreLinkChain(t *testing.T, hops int) (realDir string, data string) {
	t.Helper()
	base, err := filepath.EvalSymlinks(t.TempDir())
	require.NoError(t, err)
	realDir = filepath.Join(base, "real")
	require.NoError(t, os.Mkdir(realDir, 0o700))
	target := "real"
	for hop := 1; hop <= hops; hop++ {
		link := fmt.Sprintf("l%d", hop)
		require.NoError(t, os.Symlink(target, filepath.Join(base, link)))
		target = link
	}
	return realDir, filepath.Join(base, target, "data")
}

func TestRecoveryStoreAcceptsFortySymlinkHops(t *testing.T) {
	repo := newTestRepo(t)
	_, data := newStoreLinkChain(t, 40)

	// The kernel can have a lower limit than the guard, so do not run the writers.
	_, err := openRecoveryStore(t.Context(), repo, data)
	require.Nil(t, err)
}

func TestSnapshotRejectsFortyOneSymlinkHops(t *testing.T) {
	realDir, data := newStoreLinkChain(t, 41)
	repo := filepath.Join(filepath.Dir(realDir), "repo")
	newDirtyRecoveryRepoAt(t, repo)

	result := Snapshot(t.Context(), repo, data)
	requireRefusal(t, result, "INVALID_INPUT")
	require.Equal(t, "not_attempted", result.Log)
	require.Nil(t, result.SnapshotID)
	cause, ok := strings.CutPrefix(result.Error.Message, fmt.Sprintf("cannot inspect recovery store directory %q: readlink ", data))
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

func TestSnapshotRejectsStoreSymlinkCycle(t *testing.T) {
	base, err := filepath.EvalSymlinks(t.TempDir())
	require.NoError(t, err)
	repo := filepath.Join(base, "repo")
	newDirtyRecoveryRepoAt(t, repo)
	loop := filepath.Join(base, "loop")
	require.NoError(t, os.Mkdir(loop, 0o700))
	first, second := filepath.Join(loop, "a"), filepath.Join(loop, "b")
	require.NoError(t, os.Symlink("b", first))
	require.NoError(t, os.Symlink("a", second))
	data := filepath.Join(first, "data")

	result := Snapshot(t.Context(), repo, data)
	requireRefusal(t, result, "INVALID_INPUT")
	require.Equal(t, "not_attempted", result.Log)
	require.Nil(t, result.SnapshotID)
	cause, ok := strings.CutPrefix(result.Error.Message, fmt.Sprintf("cannot inspect recovery store directory %q: readlink ", data))
	require.True(t, ok, "%s", result.Error.Message)
	require.Contains(t, cause, syscall.ELOOP.Error())

	requireStoreLinkTarget(t, first, "b")
	requireStoreLinkTarget(t, second, "a")
	entries, err := os.ReadDir(loop)
	require.NoError(t, err)
	require.Len(t, entries, 2)
	requireAbsent(t, filepath.Join(repo, ".git", "actalog"))
	require.Empty(t, runGit(t, repo, "for-each-ref", "refs/actalog/snapshots"))
	require.Empty(t, runGit(t, repo, "stash", "list"))
	require.Equal(t, "dirty\n", readFile(t, filepath.Join(repo, "file.txt")))
}

func TestSnapshotUsesStoreBelowExternalLink(t *testing.T) {
	base := t.TempDir()
	repo := filepath.Join(base, "repo")
	newDirtyRecoveryRepoAt(t, repo)
	realDir := filepath.Join(base, "real")
	require.NoError(t, os.Mkdir(realDir, 0o700))
	link := filepath.Join(base, "link")
	require.NoError(t, os.Symlink("real", link))
	requireSameDirectory(t, realDir, link)
	requireAbsent(t, filepath.Join(realDir, "new"))

	result := Snapshot(t.Context(), repo, filepath.Join(link, "new", "data"))
	require.True(t, result.OK, "%+v", result.Error)
	require.Equal(t, "written", result.Log)
	require.NotNil(t, result.SnapshotID)

	data := filepath.Join(realDir, "new", "data")
	require.FileExists(t, savedBundle(data, *result.SnapshotID))
	require.Equal(t, []recovery.Result{result}, readResultLog(t, data))
	requireNoRecoveryFiles(t, repo)
}
