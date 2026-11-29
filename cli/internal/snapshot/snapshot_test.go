package snapshot

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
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

func readFile(t *testing.T, path string) string {
	t.Helper()
	//nolint:gosec // Read only a fixture or log in the temporary test directory.
	data, err := os.ReadFile(path)
	require.NoError(t, err)
	return string(data)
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
	require.True(t, saved.OK, "%+v", saved.Error)
	require.Equal(t, staged, runGit(t, path, "diff", "--cached", "--binary"))
	require.Equal(t, status, runGit(t, path, "status", "--porcelain=v1"))
	require.Equal(t, "unstaged\n", readFile(t, tracked))
	require.Equal(t, "loose\x00bytes\n", readFile(t, filepath.Join(path, "loose.txt")))
	require.Equal(t, "ignored\r\n", readFile(t, filepath.Join(path, "keep.secret")))
	require.Equal(t, stashes, runGit(t, path, "stash", "list", "--format=%H %gs"))

	clone := filepath.Join(t.TempDir(), "clone")
	runGit(t, path, "clone", "--no-local", path, clone)
	head := runGit(t, clone, "rev-parse", "HEAD")
	result := Rollback(t.Context(), clone, dataDir, *saved.SnapshotID)
	require.True(t, result.OK, "%+v", result.Error)
	require.Equal(t, "completed", result.Effect)
	require.Equal(t, head, runGit(t, clone, "rev-parse", "HEAD"))
	require.Equal(t, staged, runGit(t, clone, "diff", "--cached", "--binary"))
	require.Equal(t, status, runGit(t, clone, "status", "--porcelain=v1"))
	require.Equal(t, "unstaged\n", readFile(t, filepath.Join(clone, "file.txt")))
	require.Equal(t, "loose\x00bytes\n", readFile(t, filepath.Join(clone, "loose.txt")))
	require.FileExists(t, filepath.Join(dataDir, "git", "snapshots", *saved.SnapshotID+".bundle"))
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
	bundle := filepath.Join(dataDir, "git", "snapshots", *result.SnapshotID+".bundle")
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
	data := readFile(t, filepath.Join(dataDir, "git", "log.jsonl"))
	var logged recovery.Result
	require.NoError(t, json.Unmarshal([]byte(data), &logged))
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
	require.Equal(t, "local\n", readFile(t, filepath.Join(path, "file.txt")))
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

func TestLogFailureKeepsCompletedWork(t *testing.T) {
	path := newTestRepo(t)
	dataDir := t.TempDir()
	require.NoError(t, os.MkdirAll(filepath.Join(dataDir, "git", "log.jsonl"), 0o700))
	loose := filepath.Join(path, "loose.txt")
	require.NoError(t, os.WriteFile(loose, []byte("saved\n"), 0o600))

	saved := Snapshot(t.Context(), path, dataDir)
	require.False(t, saved.OK)
	require.NotNil(t, saved.Error)
	require.Equal(t, "LOG_FAILED", saved.Error.Code)
	require.Equal(t, "failed", saved.Log)
	require.Equal(t, "completed", saved.Effect)
	require.NotNil(t, saved.SnapshotID)
	bundle := filepath.Join(dataDir, "git", "snapshots", *saved.SnapshotID+".bundle")
	require.FileExists(t, bundle)

	require.NoError(t, os.Remove(loose))
	result := Rollback(t.Context(), path, dataDir, *saved.SnapshotID)
	require.False(t, result.OK)
	require.NotNil(t, result.Error)
	require.Equal(t, "LOG_FAILED", result.Error.Code)
	require.Equal(t, "failed", result.Log)
	require.Equal(t, "completed", result.Effect)
	require.Equal(t, saved.SnapshotID, result.SnapshotID)
	require.NotEqual(t, saved.OperationID, result.OperationID)
	require.Equal(t, "saved\n", readFile(t, loose))
	require.FileExists(t, bundle)
	require.NoFileExists(t, filepath.Join(path, ".git", "actalog", "operation.lock"))
}

func TestLockOutlivesResultAppend(t *testing.T) {
	path := newTestRepo(t)
	dataDir := t.TempDir()
	loose := filepath.Join(path, "loose.txt")
	require.NoError(t, os.WriteFile(loose, []byte("saved\n"), 0o600))
	finish := resultFinisher(func(storeDir string, result recovery.Result, err error) recovery.Result {
		finished := recovery.Finish(storeDir, result, err)
		require.NoError(t, os.Remove(filepath.Join(path, ".git", "actalog", "operation.lock")))
		return finished
	})

	saved := finish.snapshot(t.Context(), path, dataDir)
	require.False(t, saved.OK)
	require.NotNil(t, saved.Error)
	require.Equal(t, "OPERATION_FAILED", saved.Error.Code)
	require.Contains(t, saved.Error.Message, "operation.lock")
	require.Equal(t, "completed", saved.Effect)
	require.Equal(t, "written", saved.Log)
	require.NotNil(t, saved.SnapshotID)
	logPath := filepath.Join(dataDir, "git", "log.jsonl")
	type record struct {
		OK         bool                   `json:"ok"`
		Error      *recovery.CommandError `json:"error"`
		SnapshotID *string                `json:"snapshot_id"`
	}
	var records []record
	for line := range strings.Lines(readFile(t, logPath)) {
		var logged record
		require.NoError(t, json.Unmarshal([]byte(line), &logged))
		records = append(records, logged)
	}
	require.Equal(t, []record{{OK: true, SnapshotID: saved.SnapshotID}}, records)

	require.NoError(t, os.Remove(loose))
	require.NoError(t, os.Remove(logPath))
	require.NoError(t, os.Mkdir(logPath, 0o700))
	result := finish.rollback(t.Context(), path, dataDir, *saved.SnapshotID)
	require.False(t, result.OK)
	require.NotNil(t, result.Error)
	require.Equal(t, "LOG_FAILED", result.Error.Code)
	require.Contains(t, result.Error.Message, "log.jsonl")
	require.Contains(t, result.Error.Message, "operation.lock")
	require.Equal(t, "completed", result.Effect)
	require.Equal(t, "failed", result.Log)
	require.Equal(t, saved.SnapshotID, result.SnapshotID)
	require.Equal(t, "saved\n", readFile(t, loose))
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
			require.NotNil(t, result.Error)
			require.Equal(t, "UNSUPPORTED_TARGET", result.Error.Code)
			require.Equal(t, "none", result.Effect)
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
		require.NotNil(t, result.Error)
		require.Equal(t, "UNSUPPORTED_TARGET", result.Error.Code)
		require.Equal(t, "none", result.Effect)
	})
	t.Run("populated bare repository", func(t *testing.T) {
		path := newTestRepo(t)
		bare := t.TempDir()
		runGit(t, path, "clone", "--bare", path, bare)
		result := Snapshot(t.Context(), bare, t.TempDir())
		require.NotNil(t, result.Error)
		require.Equal(t, "UNSUPPORTED_TARGET", result.Error.Code)
		require.Equal(t, "none", result.Effect)
	})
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
	path := t.TempDir()
	runGit(t, main, "worktree", "add", "--detach", path)
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("saved\n"), 0o600))
	dataDir := filepath.Join(main, ".git", "local-data")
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
			require.NotNil(t, result.Error)
			require.Equal(t, "LOCAL_CHANGES_WOULD_BE_OVERWRITTEN", result.Error.Code)
			require.Equal(t, "none", result.Effect)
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
	path := newTestRepo(t)
	dir := filepath.Join(path, "data")
	require.NoError(t, os.Mkdir(dir, 0o700))
	alias := filepath.Join(t.TempDir(), "alias")
	require.NoError(t, os.Symlink(dir, alias))
	for _, test := range []struct{ name, store string }{
		{"direct", filepath.Join(dir, "child")},
		{"symlink", alias},
		{"missing child of symlink", filepath.Join(alias, "child")},
	} {
		t.Run(test.name, func(t *testing.T) {
			result := Snapshot(t.Context(), path, test.store)
			require.NotNil(t, result.Error)
			require.Equal(t, "INVALID_INPUT", result.Error.Code)
			require.Equal(t, "none", result.Effect)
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
			require.NotNil(t, result.Error)
			require.Equal(t, "UNSUPPORTED_TARGET", result.Error.Code)
			require.Equal(t, "none", result.Effect)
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
	dataDir := t.TempDir()
	require.NoError(t, os.WriteFile(filepath.Join(path, "loose.txt"), []byte("saved\n"), 0o600))
	saved := Snapshot(t.Context(), path, dataDir)
	require.True(t, saved.OK, "%+v", saved.Error)
	linked := t.TempDir()
	runGit(t, path, "worktree", "add", "--detach", linked)
	require.NoError(t, os.WriteFile(filepath.Join(linked, "fresh.txt"), []byte("fresh\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, ".git", "actalog", "operation.lock"), []byte("held"), 0o600))

	capture := Snapshot(t.Context(), linked, dataDir)
	require.NotNil(t, capture.Error)
	require.Equal(t, "LOCK_HELD", capture.Error.Code)
	require.Equal(t, "none", capture.Effect)
	bundles, err := os.ReadDir(filepath.Join(dataDir, "git", "snapshots"))
	require.NoError(t, err)
	require.Len(t, bundles, 1)

	restored := Rollback(t.Context(), linked, dataDir, *saved.SnapshotID)
	require.NotNil(t, restored.Error)
	require.Equal(t, "LOCK_HELD", restored.Error.Code)
	require.Equal(t, "none", restored.Effect)
	require.NoFileExists(t, filepath.Join(linked, "loose.txt"))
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
	require.Equal(t, "saved\n", readFile(t, filepath.Join(path, "file.txt")))
}
