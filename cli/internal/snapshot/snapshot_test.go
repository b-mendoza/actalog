package snapshot

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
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

func TestCapturePreservesSeparateStates(t *testing.T) {
	path := newTestRepo(t)
	dataDir := t.TempDir()
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("staged\n"), 0o600))
	runGit(t, path, "add", "file.txt")
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("unstaged\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "loose.txt"), []byte("loose\x00bytes\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "keep.secret"), []byte("ignored\r\n"), 0o600))
	staged := runGit(t, path, "diff", "--cached", "--binary")
	status := runGit(t, path, "status", "--porcelain=v1")
	stashes := runGit(t, path, "stash", "list")
	result := Snapshot(t.Context(), path, dataDir)
	require.Nil(t, result.Error)
	require.True(t, result.OK)
	require.Equal(t, "git.snapshot", result.Operation)
	require.Equal(t, result.OperationID, *result.SnapshotID)
	require.Regexp(t, `^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`, *result.SnapshotID)
	require.Equal(t, staged, runGit(t, path, "diff", "--cached", "--binary"))
	require.Equal(t, status, runGit(t, path, "status", "--porcelain=v1"))
	require.Equal(t, stashes, runGit(t, path, "stash", "list"))
	//nolint:gosec // Read only a file in the fresh temporary test repository or store.
	content, err := os.ReadFile(filepath.Join(path, "file.txt"))
	require.NoError(t, err)
	require.Equal(t, "unstaged\n", string(content))
	//nolint:gosec // Read only a file in the fresh temporary test repository or store.
	content, err = os.ReadFile(filepath.Join(path, "loose.txt"))
	require.NoError(t, err)
	require.Equal(t, "loose\x00bytes\n", string(content))
	//nolint:gosec // Read only a file in the fresh temporary test repository or store.
	content, err = os.ReadFile(filepath.Join(path, "keep.secret"))
	require.NoError(t, err)
	require.Equal(t, "ignored\r\n", string(content))
}

func TestSnapshotStoresPrivateBundle(t *testing.T) {
	path := newTestRepo(t)
	dataDir := t.TempDir()
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("saved\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "loose.txt"), []byte("saved\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "keep.secret"), []byte("ignored\n"), 0o600))
	result := Snapshot(t.Context(), path, dataDir)
	require.Nil(t, result.Error)
	ref := "refs/actalog/snapshots/" + *result.SnapshotID
	bundle := filepath.Join(dataDir, "git", "snapshots", *result.SnapshotID+".bundle")
	heads := strings.Fields(runGit(t, path, "bundle", "list-heads", bundle, ref))
	require.Equal(t, []string{strings.TrimSpace(runGit(t, path, "rev-parse", ref)), ref}, heads)
	require.NotContains(t, runGit(t, path, "ls-tree", "-r", ref+"^3"), "keep.secret")
	info, err := os.Stat(bundle)
	require.NoError(t, err)
	require.Equal(t, os.FileMode(0o600), info.Mode().Perm())
	entries, err := os.ReadDir(filepath.Dir(bundle))
	require.NoError(t, err)
	require.Len(t, entries, 1)
}

func TestRollbackRestoresSeparateStates(t *testing.T) {
	path := newTestRepo(t)
	dataDir := t.TempDir()
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("staged\n"), 0o600))
	runGit(t, path, "add", "file.txt")
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("unstaged\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "loose.txt"), []byte("loose\x00bytes\n"), 0o600))
	staged := runGit(t, path, "diff", "--cached", "--binary")
	status := runGit(t, path, "status", "--porcelain=v1")
	head := runGit(t, path, "rev-parse", "HEAD")
	result := Snapshot(t.Context(), path, dataDir)
	require.Nil(t, result.Error)
	runGit(t, path, "reset", "--hard")
	runGit(t, path, "clean", "-fd")
	restored := Rollback(t.Context(), path, dataDir, *result.SnapshotID)
	require.Nil(t, restored.Error)
	require.True(t, restored.OK)
	require.Equal(t, "completed", restored.Effect)
	require.Equal(t, head, runGit(t, path, "rev-parse", "HEAD"))
	require.Equal(t, staged, runGit(t, path, "diff", "--cached", "--binary"))
	require.Equal(t, status, runGit(t, path, "status", "--porcelain=v1"))
	//nolint:gosec // Read only a file in the fresh temporary test repository or store.
	content, err := os.ReadFile(filepath.Join(path, "loose.txt"))
	require.NoError(t, err)
	require.Equal(t, "loose\x00bytes\n", string(content))
	require.FileExists(t, filepath.Join(dataDir, "git", "snapshots", *result.SnapshotID+".bundle"))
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
	require.NoDirExists(t, filepath.Join(dataDir, "git", "snapshots"))
	require.Equal(t, before, runGit(t, path, "rev-parse", "HEAD"))
	//nolint:gosec // Read only a fixture or log in the temporary test directory.
	data, err := os.ReadFile(filepath.Join(dataDir, "git", "log.jsonl"))
	require.NoError(t, err)
	var logged recovery.Result
	require.NoError(t, json.Unmarshal(data, &logged))
	require.Equal(t, result, logged)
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
	require.NotNil(t, result.Error)
	require.Equal(t, "LOCAL_CHANGES_WOULD_BE_OVERWRITTEN", result.Error.Code)
	require.Equal(t, "none", result.Effect)
	require.Equal(t, before, runGit(t, path, "diff", "--binary"))
	//nolint:gosec // Read only a file in the fresh temporary test repository or store.
	content, err := os.ReadFile(filepath.Join(path, "file.txt"))
	require.NoError(t, err)
	require.Equal(t, "local\n", string(content))
}

func TestRollbackInFreshCloneUsesBundle(t *testing.T) {
	path := newTestRepo(t)
	dataDir := t.TempDir()
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("saved\n"), 0o600))
	saved := Snapshot(t.Context(), path, dataDir)
	require.Nil(t, saved.Error)
	clone := filepath.Join(t.TempDir(), "clone")
	runGit(t, path, "clone", "--no-local", path, clone)
	result := Rollback(t.Context(), clone, dataDir, *saved.SnapshotID)
	require.Nil(t, result.Error)
	require.True(t, result.OK)
	//nolint:gosec // Read only a file in the fresh temporary test repository or store.
	content, err := os.ReadFile(filepath.Join(clone, "file.txt"))
	require.NoError(t, err)
	require.Equal(t, "saved\n", string(content))
}

func TestUnknownAndInvalidSnapshotIDs(t *testing.T) {
	path := newTestRepo(t)
	for _, test := range []struct {
		id   string
		code string
	}{
		{id: "0d94f260-179c-4385-a0af-a7dc3d820afa", code: "SNAPSHOT_NOT_FOUND"},
		{id: "../../record", code: "INVALID_INPUT"},
	} {
		t.Run(test.code, func(t *testing.T) {
			result := Rollback(t.Context(), path, t.TempDir(), test.id)
			require.NotNil(t, result.Error)
			require.Equal(t, test.code, result.Error.Code)
			require.Equal(t, "none", result.Effect)
		})
	}
}

func TestCaptureKeepsForeignStash(t *testing.T) {
	path := newTestRepo(t)
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("foreign\n"), 0o600))
	runGit(t, path, "stash", "push", "-u", "-m", "foreign")
	before := runGit(t, path, "stash", "list", "--format=%H %gs")
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("ours\n"), 0o600))
	result := Snapshot(t.Context(), path, t.TempDir())
	require.Nil(t, result.Error)
	require.True(t, result.OK)
	require.Equal(t, before, runGit(t, path, "stash", "list", "--format=%H %gs"))
}

func TestOperationRetainsLockDuringResultAppend(t *testing.T) {
	for _, holder := range []string{"Snapshot", "Rollback"} {
		t.Run(holder, func(t *testing.T) {
			ctx := t.Context()
			path := newTestRepo(t)
			dataDir := t.TempDir()
			require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("staged\n"), 0o600))
			runGit(t, path, "add", "file.txt")
			saved := Snapshot(ctx, path, dataDir)
			require.True(t, saved.OK, "%+v", saved.Error)
			runGit(t, path, "reset", "--hard")
			loose := filepath.Join(path, "loose.txt")
			require.NoError(t, os.WriteFile(loose, []byte("saved loose\n"), 0o600))
			looseSnapshot := Snapshot(ctx, path, dataDir)
			require.True(t, looseSnapshot.OK, "%+v", looseSnapshot.Error)
			require.NoError(t, os.Remove(loose))
			require.NoError(t, os.WriteFile(filepath.Join(path, "fresh.txt"), []byte("fresh\n"), 0o600))

			repo, err := openRepository(ctx, path)
			require.NoError(t, err)
			finish := competingFinisher(t, repo, dataDir, *saved.SnapshotID)
			var result recovery.Result
			if holder == "Snapshot" {
				result = finish.snapshot(ctx, path, dataDir)
			} else {
				result = finish.rollback(ctx, path, dataDir, *looseSnapshot.SnapshotID)
			}
			require.True(t, result.OK, "%+v", result.Error)
			require.Equal(t, "written", result.Log)
			requireLockAbsent(t, path)
			after := Rollback(ctx, path, dataDir, *saved.SnapshotID)
			require.True(t, after.OK, "%+v", after.Error)
		})
	}
}

func competingFinisher(t *testing.T, repo repository, dataDir string, snapshotID string) resultFinisher {
	t.Helper()
	return func(storeDir string, result recovery.Result, operationErr error) recovery.Result {
		t.Run("competing Snapshot", func(t *testing.T) {
			before := repositoryState(t, repo)
			competing := Snapshot(t.Context(), repo.path, dataDir)
			requireBlockedOperation(t, competing, before, repo)
		})
		t.Run("competing Rollback", func(t *testing.T) {
			before := repositoryState(t, repo)
			competing := Rollback(t.Context(), repo.path, dataDir, snapshotID)
			requireBlockedOperation(t, competing, before, repo)
		})
		return recovery.Finish(storeDir, result, operationErr)
	}
}

func repositoryState(t *testing.T, repo repository) [3]string {
	t.Helper()
	state, err := repo.state(t.Context())
	require.NoError(t, err)
	return [3]string{state, runGit(t, repo.path, "stash", "list"), runGit(t, repo.path, "show-ref")}
}

func requireBlockedOperation(t *testing.T, result recovery.Result, before [3]string, repo repository) {
	t.Helper()
	require.False(t, result.OK, "competing operation succeeded with effect %q", result.Effect)
	require.NotNil(t, result.Error)
	require.Equal(t, "LOCK_HELD", result.Error.Code)
	require.Equal(t, "none", result.Effect)
	require.Equal(t, before, repositoryState(t, repo))
}

func requireLockAbsent(t *testing.T, path string) {
	t.Helper()
	_, err := os.Lstat(filepath.Join(path, ".git", "actalog", "operation.lock"))
	require.ErrorIs(t, err, os.ErrNotExist)
}

func TestSnapshotReportsLogFailureWithoutLosingBundle(t *testing.T) {
	path := newTestRepo(t)
	dataDir := t.TempDir()
	require.NoError(t, os.MkdirAll(filepath.Join(dataDir, "git", "log.jsonl"), 0o700))
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("saved\n"), 0o600))
	result := Snapshot(t.Context(), path, dataDir)
	require.NotNil(t, result.Error)
	require.False(t, result.OK)
	require.Equal(t, "LOG_FAILED", result.Error.Code)
	require.Equal(t, "failed", result.Log)
	require.Equal(t, "completed", result.Effect)
	require.FileExists(t, filepath.Join(dataDir, "git", "snapshots", *result.SnapshotID+".bundle"))
	requireLockAbsent(t, path)
	after := Snapshot(t.Context(), path, dataDir)
	require.NotNil(t, after.Error)
	require.Equal(t, "LOG_FAILED", after.Error.Code)
}

func TestRollbackReportsLogFailureWithoutLosingBundle(t *testing.T) {
	path := newTestRepo(t)
	dataDir := t.TempDir()
	loose := filepath.Join(path, "loose.txt")
	require.NoError(t, os.WriteFile(loose, []byte("saved\n"), 0o600))
	saved := Snapshot(t.Context(), path, dataDir)
	require.True(t, saved.OK, "%+v", saved.Error)
	require.NoError(t, os.Remove(loose))
	logPath := filepath.Join(dataDir, "git", "log.jsonl")
	require.NoError(t, os.Remove(logPath))
	require.NoError(t, os.Mkdir(logPath, 0o700))

	result := Rollback(t.Context(), path, dataDir, *saved.SnapshotID)
	require.NotNil(t, result.Error)
	require.False(t, result.OK)
	require.Equal(t, "LOG_FAILED", result.Error.Code)
	require.Equal(t, "failed", result.Log)
	require.Equal(t, "completed", result.Effect)
	require.Equal(t, saved.SnapshotID, result.SnapshotID)
	require.FileExists(t, filepath.Join(dataDir, "git", "snapshots", *saved.SnapshotID+".bundle"))
	//nolint:gosec // Read only a file in the fresh temporary test repository.
	content, err := os.ReadFile(loose)
	require.NoError(t, err)
	require.Equal(t, "saved\n", string(content))
	requireLockAbsent(t, path)
	after := Snapshot(t.Context(), path, dataDir)
	require.NotNil(t, after.Error)
	require.Equal(t, "LOG_FAILED", after.Error.Code)
}

func TestSnapshotReportsUnlockFailureAfterResultAppend(t *testing.T) {
	for _, logStatus := range []string{"written", "failed"} {
		t.Run(logStatus, func(t *testing.T) {
			path := newTestRepo(t)
			dataDir := t.TempDir()
			root, err := filepath.EvalSymlinks(path)
			require.NoError(t, err)
			lockPath := filepath.Join(root, ".git", "actalog", "operation.lock")
			logPath := filepath.Join(dataDir, "git", "log.jsonl")
			require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("saved\n"), 0o600))
			if logStatus == "failed" {
				require.NoError(t, os.MkdirAll(logPath, 0o700))
			}
			result := resultFinisher(func(storeDir string, result recovery.Result, err error) recovery.Result {
				finished := recovery.Finish(storeDir, result, err)
				require.NoError(t, os.RemoveAll(lockPath))
				return finished
			}).snapshot(t.Context(), path, dataDir)
			require.False(t, result.OK)
			require.NotNil(t, result.Error)
			require.Contains(t, result.Error.Message, "remove "+lockPath)
			require.Equal(t, "completed", result.Effect)
			require.Equal(t, &result.OperationID, result.SnapshotID)
			require.Equal(t, logStatus, result.Log)
			if logStatus == "failed" {
				require.Equal(t, "LOG_FAILED", result.Error.Code)
				require.Contains(t, result.Error.Message, "local log failed")
				return
			}
			require.Equal(t, "OPERATION_FAILED", result.Error.Code)
			//nolint:gosec // Read only the log in the temporary test store.
			data, err := os.ReadFile(logPath)
			require.NoError(t, err)
			var logged recovery.Result
			require.NoError(t, json.Unmarshal(data, &logged))
			require.True(t, logged.OK)
			require.Nil(t, logged.Error)
			require.Equal(t, result.SnapshotID, logged.SnapshotID)
		})
	}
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
	//nolint:gosec // Read only a file in the fresh temporary test repository or store.
	content, err := os.ReadFile(filepath.Join(path, "loose.txt"))
	require.NoError(t, err)
	require.Equal(t, "current loose\n", string(content))
	//nolint:gosec // Read only a file in the fresh temporary test repository or store.
	content, err = os.ReadFile(filepath.Join(path, "file.txt"))
	require.NoError(t, err)
	require.Equal(t, "saved\n", string(content))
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
	//nolint:gosec // Read only a file in the fresh temporary test repository or store.
	content, err := os.ReadFile(filepath.Join(path, "file.txt"))
	require.NoError(t, err)
	require.Equal(t, "one\nstaged\nthree\nmoved\nfive\nsix\nseven\n", string(content))
	require.Empty(t, runGit(t, path, "diff", "--cached"))
}

func TestSnapshotRejectsActiveGitStates(t *testing.T) {
	for _, marker := range []string{"MERGE_HEAD", "rebase-apply", "rebase-merge", "CHERRY_PICK_HEAD", "REVERT_HEAD", "BISECT_START", "index.lock"} {
		t.Run(marker, func(t *testing.T) {
			path := newTestRepo(t)
			require.NoError(t, os.WriteFile(filepath.Join(path, ".git", marker), []byte("active"), 0o600))
			result := Snapshot(t.Context(), path, t.TempDir())
			require.NotNil(t, result.Error)
			require.Equal(t, "UNSUPPORTED_TARGET", result.Error.Code)
			require.Equal(t, "none", result.Effect)
			require.NoDirExists(t, filepath.Join(path, ".git", "actalog"))
		})
	}
}

func TestSnapshotRejectsUnbornAndBareRepositories(t *testing.T) {
	for _, bare := range []bool{false, true} {
		t.Run(strconv.FormatBool(bare), func(t *testing.T) {
			t.Setenv("HOME", t.TempDir())
			t.Setenv("GIT_CONFIG_GLOBAL", "/dev/null")
			path := t.TempDir()
			args := []string{"init", "-b", "main"}
			if bare {
				args = append(args, "--bare")
			}
			runGit(t, path, args...)
			result := Snapshot(t.Context(), path, t.TempDir())
			require.NotNil(t, result.Error)
			require.Equal(t, "UNSUPPORTED_TARGET", result.Error.Code)
			require.Equal(t, "none", result.Effect)
		})
	}
}

func TestRollbackKeepsPrimaryErrorWhenLogFails(t *testing.T) {
	path := newTestRepo(t)
	dataDir := t.TempDir()
	require.NoError(t, os.MkdirAll(filepath.Join(dataDir, "git", "log.jsonl"), 0o700))
	result := Rollback(t.Context(), path, dataDir, "0d94f260-179c-4385-a0af-a7dc3d820afa")
	require.NotNil(t, result.Error)
	require.False(t, result.OK)
	require.Equal(t, "SNAPSHOT_NOT_FOUND", result.Error.Code)
	require.Equal(t, "failed", result.Log)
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

func TestCaptureHonorsGlobalExcludesWithoutUserIdentity(t *testing.T) {
	path := newTestRepo(t)
	dataDir := t.TempDir()
	global := filepath.Join(t.TempDir(), "gitconfig")
	excludes := filepath.Join(t.TempDir(), "ignore")
	require.NoError(t, os.WriteFile(excludes, []byte("private.txt\n"), 0o600))
	t.Setenv("GIT_CONFIG_GLOBAL", global)
	runGit(t, path, "config", "--global", "core.excludesFile", excludes)
	runGit(t, path, "config", "--unset", "user.name")
	runGit(t, path, "config", "--unset", "user.email")
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("saved\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "private.txt"), []byte("private\n"), 0o600))
	saved := Snapshot(t.Context(), path, dataDir)
	require.Nil(t, saved.Error)
	ref := "refs/actalog/snapshots/" + *saved.SnapshotID
	require.Equal(t, "Actalog <actalog@localhost>", strings.TrimSpace(runGit(t, path, "show", "-s", "--format=%an <%ae>", ref)))
	require.NotContains(t, runGit(t, path, "ls-tree", "-r", ref), "private.txt")
	//nolint:gosec // Read only the private file in the temporary repository.
	content, err := os.ReadFile(filepath.Join(path, "private.txt"))
	require.NoError(t, err)
	require.Equal(t, "private\n", string(content))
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
	//nolint:gosec // Read only the file in the fresh temporary repository.
	content, err := os.ReadFile(filepath.Join(path, "file.txt"))
	require.NoError(t, err)
	require.Equal(t, "current\n", string(content))
}

func TestSnapshotRejectsStoreInsideGitDirectory(t *testing.T) {
	path := newTestRepo(t)
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("saved\n"), 0o600))
	dataDir := filepath.Join(path, ".git", "local-data")
	result := Snapshot(t.Context(), path, dataDir)
	require.NotNil(t, result.Error)
	require.Equal(t, "INVALID_INPUT", result.Error.Code)
	require.Equal(t, "none", result.Effect)
	require.Equal(t, "not_attempted", result.Log)
	require.NoDirExists(t, dataDir)
	require.Empty(t, runGit(t, path, "stash", "list"))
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
	require.NotNil(t, result.Error)
	require.False(t, result.OK)
	require.Equal(t, "LOCAL_CHANGES_WOULD_BE_OVERWRITTEN", result.Error.Code)
	require.Equal(t, "none", result.Effect)
	require.Equal(t, before, runGit(t, path, "status", "--porcelain=v1"))
	//nolint:gosec // Read only a fixture in this temporary repository.
	content, err := os.ReadFile(filepath.Join(path, "file.txt"))
	require.NoError(t, err)
	require.Equal(t, "base\n", string(content))
	//nolint:gosec // Read only a fixture in this temporary repository.
	content, err = os.ReadFile(filepath.Join(path, "loose.txt"))
	require.NoError(t, err)
	require.Equal(t, "current ignored\n", string(content))
}

func TestRollbackPreservesIgnoredFileAtStagedAddition(t *testing.T) {
	path := newTestRepo(t)
	dataDir := t.TempDir()
	require.NoError(t, os.WriteFile(filepath.Join(path, "added.txt"), []byte("snapshot\n"), 0o600))
	runGit(t, path, "add", "added.txt")
	saved := Snapshot(t.Context(), path, dataDir)
	require.Nil(t, saved.Error)
	runGit(t, path, "reset", "--hard")
	require.NoError(t, os.WriteFile(filepath.Join(path, ".gitignore"), []byte("added.txt\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "added.txt"), []byte("current ignored\n"), 0o600))
	result := Rollback(t.Context(), path, dataDir, *saved.SnapshotID)
	require.NotNil(t, result.Error)
	require.Equal(t, "LOCAL_CHANGES_WOULD_BE_OVERWRITTEN", result.Error.Code)
	require.Equal(t, "none", result.Effect)
	//nolint:gosec // Read only a fixture in this temporary repository.
	content, err := os.ReadFile(filepath.Join(path, "added.txt"))
	require.NoError(t, err)
	require.Equal(t, "current ignored\n", string(content))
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
	content, err := (repository{path: path}).git(t.Context(), "show", ref+":file.txt")
	require.NoError(t, err)
	require.Equal(t, "selected\n", string(content))
	//nolint:gosec // Read only a fixture or log in the temporary test directory.
	content, err = os.ReadFile(filepath.Join(other, "file.txt"))
	require.NoError(t, err)
	require.Equal(t, "other\n", string(content))
}

func TestSnapshotRejectsStoreInsideWorkTree(t *testing.T) {
	path := newTestRepo(t)
	dataDir := filepath.Join(path, "data")
	result := Snapshot(t.Context(), path, dataDir)
	require.NotNil(t, result.Error)
	require.Equal(t, "INVALID_INPUT", result.Error.Code)
	require.Equal(t, "none", result.Effect)
	require.NoDirExists(t, dataDir)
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
			require.NotNil(t, result.Error)
			require.Equal(t, "UNSUPPORTED_TARGET", result.Error.Code)
			require.Equal(t, "none", result.Effect)
			//nolint:gosec // Read only a fixture in this temporary repository.
			content, err := os.ReadFile(filepath.Join(path, "file.txt"))
			require.NoError(t, err)
			require.Equal(t, "saved\n", string(content))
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
	require.NotNil(t, result.Error)
	require.False(t, result.OK)
	require.Equal(t, "UNSUPPORTED_TARGET", result.Error.Code)
	require.Contains(t, result.Error.Message, "loose.new")
	require.Equal(t, "none", result.Effect)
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
	require.NotNil(t, result.Error)
	require.Equal(t, "UNSUPPORTED_TARGET", result.Error.Code)
	require.Equal(t, "none", result.Effect)
	target, err := os.Readlink(filepath.Join(path, "link"))
	require.NoError(t, err)
	require.Equal(t, "another.txt", target)
}

func TestLinkedWorktreeUsesCommonOperationLock(t *testing.T) {
	path := newTestRepo(t)
	linked := filepath.Join(t.TempDir(), "linked")
	runGit(t, path, "worktree", "add", "-b", "linked", linked)
	require.NoError(t, os.MkdirAll(filepath.Join(path, ".git", "actalog"), 0o700))
	require.NoError(t, os.WriteFile(filepath.Join(path, ".git", "actalog", "operation.lock"), []byte("held"), 0o600))
	result := Snapshot(t.Context(), linked, t.TempDir())
	require.NotNil(t, result.Error)
	require.Equal(t, "LOCK_HELD", result.Error.Code)
	require.Equal(t, "none", result.Effect)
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
	require.NotNil(t, result.Error)
	require.False(t, result.OK)
	require.Equal(t, "OPERATION_FAILED", result.Error.Code)
	require.Contains(t, result.Error.Message, "does not match the bundle")
	require.Equal(t, "none", result.Effect)
	require.Equal(t, before, runGit(t, path, "diff", "--binary"))
	//nolint:gosec // Read only a fixture or log in the temporary test directory.
	content, err := os.ReadFile(filepath.Join(path, "file.txt"))
	require.NoError(t, err)
	require.Equal(t, "saved\n", string(content))
}
