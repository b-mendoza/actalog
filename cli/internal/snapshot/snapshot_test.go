package snapshot

import (
	"encoding/json"
	"errors"
	"io/fs"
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

const (
	callerID    = "0d94f260-179c-4385-a0af-a7dc3d820afa"
	openCause   = "requires a non-bare repository with a work tree"
	storeCause  = "ACTALOG_DATA_DIR must be outside the repository work tree and Git directory"
	idCause     = "snapshot ID must be a canonical lowercase UUID v4"
	lookupCause = "cannot read snapshot " + callerID
	markerCause = "repository has an active Git state: MERGE_HEAD"
)

func requireFailure(t *testing.T, result recovery.Result, code string) {
	t.Helper()
	require.False(t, result.OK)
	require.NotNil(t, result.Error)
	require.Equal(t, code, result.Error.Code)
	require.NotEmpty(t, result.Error.Message)
	action := "inspect_state"
	switch code {
	case "INVALID_INPUT":
		action = "correct_input"
	case "LOCK_HELD":
		action = "wait_for_lock"
	}
	requireAdvice(t, result, action)
}

func requireRefusal(t *testing.T, result recovery.Result, code string) {
	t.Helper()
	requireFailure(t, result, code)
	require.Equal(t, "none", result.Effect)
}

func requireAdvice(t *testing.T, result recovery.Result, action string) {
	t.Helper()
	require.NotNil(t, result.Next)
	require.Equal(t, action, result.Next.Action)
	require.NotEmpty(t, result.Next.Message)
}

func requireResultIDs(t *testing.T, result recovery.Result, operation string, snapshotID string) {
	t.Helper()
	require.Equal(t, 1, result.SchemaVersion)
	require.Equal(t, operation, result.Operation)
	require.Regexp(t, `^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`, result.OperationID)
	require.Equal(t, []string{}, result.Conflicts)
	if snapshotID == "" {
		require.Nil(t, result.SnapshotID)
		return
	}
	require.Equal(t, &snapshotID, result.SnapshotID)
	if operation == "git.rollback" {
		require.NotEqual(t, snapshotID, result.OperationID)
	}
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

type recoveryTarget struct {
	path    string
	dataDir string
}

func (target recoveryTarget) commonDir(t *testing.T) string {
	t.Helper()
	return strings.TrimSpace(runGit(t, target.path, "rev-parse", "--path-format=absolute", "--git-common-dir"))
}

func bareTarget(t *testing.T) recoveryTarget {
	t.Helper()
	path := newTestRepo(t)
	bare := t.TempDir()
	runGit(t, path, "clone", "--bare", path, bare)
	target := recoveryTarget{bare, t.TempDir()}
	seed := recovery.Result{SchemaVersion: 1, OK: true, Operation: "git.snapshot", OperationID: callerID, Effect: "none", Conflicts: []string{}, Log: "written"}
	data, err := json.Marshal(seed)
	require.NoError(t, err)
	require.NoError(t, os.Mkdir(filepath.Dir(logPath(target.dataDir)), 0o700))
	require.NoError(t, os.WriteFile(logPath(target.dataDir), append(data, '\n'), 0o600))
	return target
}

func workTreeStore(t *testing.T) recoveryTarget {
	t.Helper()
	path := newTestRepo(t)
	return recoveryTarget{path, filepath.Join(path, "local-data")}
}

func linkedStore(t *testing.T) recoveryTarget {
	t.Helper()
	main := newTestRepo(t)
	linked := t.TempDir()
	runGit(t, main, "worktree", "add", "--detach", linked)
	common := strings.TrimSpace(runGit(t, main, "rev-parse", "--path-format=absolute", "--git-common-dir"))
	return recoveryTarget{linked, filepath.Join(common, "local-data")}
}

func markedTarget(t *testing.T) recoveryTarget {
	t.Helper()
	target := recoveryTarget{newTestRepo(t), t.TempDir()}
	require.NoError(t, os.WriteFile(filepath.Join(target.path, ".git", "MERGE_HEAD"), []byte("active"), 0o600))
	return target
}

func markedTargetWithBundle(t *testing.T) recoveryTarget {
	t.Helper()
	target := markedTarget(t)
	bundle := savedBundle(target.dataDir, callerID)
	require.NoError(t, os.MkdirAll(filepath.Dir(bundle), 0o700))
	require.NoError(t, os.WriteFile(bundle, []byte("placeholder"), 0o600))
	return target
}

func heldTarget(t *testing.T) recoveryTarget {
	t.Helper()
	target := recoveryTarget{newTestRepo(t), t.TempDir()}
	lock := lockFile(target.path)
	require.NoError(t, os.Mkdir(filepath.Dir(lock), 0o700))
	require.NoError(t, os.WriteFile(lock, []byte("held"), 0o600))
	return target
}

func bundleLoop(t *testing.T) recoveryTarget {
	t.Helper()
	target := recoveryTarget{newTestRepo(t), t.TempDir()}
	bundle := savedBundle(target.dataDir, callerID)
	require.NoError(t, os.MkdirAll(filepath.Dir(bundle), 0o700))
	require.NoError(t, os.Symlink(filepath.Base(bundle), bundle))
	return target
}

func bundleDirectory(t *testing.T) recoveryTarget {
	t.Helper()
	target := recoveryTarget{newTestRepo(t), t.TempDir()}
	require.NoError(t, os.MkdirAll(savedBundle(target.dataDir, callerID), 0o700))
	return target
}

func entryContents(t *testing.T, path string, entry fs.DirEntry) string {
	t.Helper()
	switch {
	case entry.IsDir():
		return "directory"
	case entry.Type()&fs.ModeSymlink != 0:
		dest, err := os.Readlink(path)
		require.NoError(t, err)
		return "link:" + dest
	default:
		require.True(t, entry.Type().IsRegular(), "%s", path)
		return "file:" + readFile(t, path)
	}
}

// Compare recovery files, not Git index stat data that preflight can refresh.
func inventory(t *testing.T, root string) map[string]string {
	t.Helper()
	entries := map[string]string{}
	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, walkErr error) error {
		if path == root && errors.Is(walkErr, fs.ErrNotExist) {
			return nil
		}
		if walkErr != nil {
			return walkErr
		}
		entries[path] = entryContents(t, path, entry)
		return nil
	})
	require.NoError(t, err)
	return entries
}

func (target recoveryTarget) workTreeState(t *testing.T) ([]string, string) {
	t.Helper()
	if strings.TrimSpace(runGit(t, target.path, "rev-parse", "--is-bare-repository")) == "true" {
		return nil, ""
	}
	entries, err := os.ReadDir(target.path)
	require.NoError(t, err)
	var paths []string
	for _, entry := range entries {
		if entry.Name() != ".git" {
			paths = append(paths, filepath.Join(target.path, entry.Name()))
		}
	}
	return paths, runGit(t, target.path, "ls-files", "--stage", "-z")
}

func (target recoveryTarget) recoveryRefs(t *testing.T) string {
	t.Helper()
	return runGit(t, target.path, "for-each-ref", "--format=%(refname) %(objectname)", "refs/actalog", "refs/stash")
}

// Take the baseline after setup. Compare the entire store for an unlogged refusal.
func (target recoveryTarget) checkPreserved(t *testing.T, lineDelta int, lockedWork bool) func() {
	t.Helper()
	gitDir := strings.TrimSpace(runGit(t, target.path, "rev-parse", "--absolute-git-dir"))
	common := target.commonDir(t)
	lockDir := filepath.Join(common, "actalog")
	workTree, staged := target.workTreeState(t)
	roots := append([]string{filepath.Join(gitDir, "MERGE_HEAD")}, workTree...)
	if lockedWork {
		roots = append(roots, filepath.Join(lockDir, "operation.lock"))
	} else {
		roots = append(roots, lockDir, filepath.Join(gitDir, "actalog"))
	}
	if lineDelta == 0 {
		roots = append(roots, target.dataDir)
	} else {
		roots = append(roots, filepath.Join(target.dataDir, "git", "snapshots"))
	}
	beforeRefs := target.recoveryRefs(t)
	before := make([]map[string]string, 0, len(roots))
	for _, root := range roots {
		before = append(before, inventory(t, root))
	}
	return func() {
		t.Helper()
		paths, entries := target.workTreeState(t)
		require.Equal(t, workTree, paths)
		require.Equal(t, staged, entries, "staged entries changed")
		require.Equal(t, beforeRefs, target.recoveryRefs(t))
		for i, root := range roots {
			require.Equal(t, before[i], inventory(t, root), "%s", root)
		}
	}
}

type rollbackFailureCase struct {
	name             string
	setup            func(*testing.T) recoveryTarget
	id               string
	code             string
	cause            string
	snapshotID       string
	log              string
	lineDelta        int
	absentStore      bool
	reportBundlePath bool
	lockedWork       bool
}

var rollbackFailureCases = []rollbackFailureCase{
	{
		name: "rollback with an invalid ID in a bare repository", setup: bareTarget, id: "nope",
		code: "UNSUPPORTED_TARGET", cause: openCause, log: "not_attempted",
	},
	{
		name: "rollback with a missing bundle in a bare repository", setup: bareTarget, id: callerID,
		code: "UNSUPPORTED_TARGET", cause: openCause, snapshotID: callerID, log: "not_attempted",
	},
	{
		name: "rollback with an invalid ID and a work tree store", setup: workTreeStore, id: "nope",
		code: "INVALID_INPUT", cause: storeCause, log: "not_attempted", absentStore: true,
	},
	{
		name: "rollback with a missing bundle and a work tree store", setup: workTreeStore, id: callerID,
		code: "INVALID_INPUT", cause: storeCause, snapshotID: callerID, log: "not_attempted", absentStore: true,
	},
	{
		name: "rollback with a missing bundle and a linked common directory store", setup: linkedStore, id: callerID,
		code: "INVALID_INPUT", cause: storeCause, snapshotID: callerID, log: "not_attempted", absentStore: true,
	},
	{
		name: "rollback with a placeholder bundle and a merge marker", setup: markedTargetWithBundle, id: callerID,
		code: "UNSUPPORTED_TARGET", cause: markerCause, snapshotID: callerID, log: "written", lineDelta: 1,
	},
	{
		name: "rollback with a bundle symlink loop", setup: bundleLoop, id: callerID,
		code: "OPERATION_FAILED", cause: lookupCause, snapshotID: callerID, log: "written", lineDelta: 1, reportBundlePath: true,
	},
	{
		name: "rollback with an invalid ID and a merge marker", setup: markedTarget, id: "nope",
		code: "INVALID_INPUT", cause: idCause, log: "written", lineDelta: 1,
	},
	{
		name: "rollback with an invalid ID and a held lock", setup: heldTarget, id: "nope",
		code: "INVALID_INPUT", cause: idCause, log: "written", lineDelta: 1,
	},
	{
		name: "rollback with a missing bundle and a merge marker", setup: markedTarget, id: callerID,
		code: "SNAPSHOT_NOT_FOUND", cause: lookupCause, snapshotID: callerID, log: "written", lineDelta: 1, reportBundlePath: true,
	},
	{
		name: "rollback with a missing bundle and a held lock", setup: heldTarget, id: callerID,
		code: "SNAPSHOT_NOT_FOUND", cause: lookupCause, snapshotID: callerID, log: "written", lineDelta: 1, reportBundlePath: true,
	},
	{
		name: "rollback with a directory at the bundle path", setup: bundleDirectory, id: callerID,
		code: "OPERATION_FAILED", cause: "bundle list-heads", snapshotID: callerID, log: "written", lineDelta: 1, reportBundlePath: true, lockedWork: true,
	},
}

func (test rollbackFailureCase) checkPaths(t *testing.T, target recoveryTarget, result recovery.Result) {
	t.Helper()
	if test.absentStore {
		requireAbsent(t, target.dataDir)
	}
	if test.reportBundlePath {
		require.Contains(t, result.Error.Message, savedBundle(target.dataDir, callerID))
	}
	if test.lockedWork {
		requireAbsent(t, lockFile(target.path))
	}
}

func TestGitRecoveryFailureLog(t *testing.T) {
	for _, test := range rollbackFailureCases {
		t.Run(test.name, func(t *testing.T) {
			target := test.setup(t)
			checkPreserved := target.checkPreserved(t, test.lineDelta, test.lockedWork)
			result := Rollback(t.Context(), target.path, target.dataDir, test.id)
			requireRefusal(t, result, test.code)
			require.Contains(t, result.Error.Message, test.cause)
			requireResultIDs(t, result, "git.rollback", test.snapshotID)
			require.Equal(t, test.log, result.Log)
			test.checkPaths(t, target, result)
			if test.lineDelta == 1 {
				require.Equal(t, []recovery.Result{result}, readResultLog(t, target.dataDir))
			}
			checkPreserved()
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
		requireResultIDs(t, saved, "git.snapshot", saved.OperationID)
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
		requireAdvice(t, result, "inspect_state")
		requireResultIDs(t, result, "git.rollback", *saved.SnapshotID)
		require.Equal(t, "written", result.Log)
		require.Equal(t, []recovery.Result{saved, result}, readResultLog(t, dataDir))
		require.Equal(t, "completed", result.Effect)
		require.Equal(t, head, runGit(t, clone, "rev-parse", "HEAD"))
		require.Equal(t, staged, runGit(t, clone, "diff", "--cached", "--binary"))
		require.Equal(t, status, runGit(t, clone, "status", "--porcelain=v1"))
		require.Equal(t, "unstaged\n", readFile(t, filepath.Join(clone, "file.txt")))
		require.Equal(t, "loose\x00bytes\n", readFile(t, filepath.Join(clone, "loose.txt")))
		require.FileExists(t, filepath.Join(dataDir, "git", "snapshots", *saved.SnapshotID+".bundle"))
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
	requireResultIDs(t, result, "git.snapshot", "")
	require.Nil(t, result.Next)
	require.Equal(t, "written", result.Log)
	requireAbsent(t, lockFile(path))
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
			requireRefusal(t, result, test.code)
		})
	}
}

func requireCompletedLogFailure(t *testing.T, result recovery.Result) {
	t.Helper()
	requireFailure(t, result, "LOG_FAILED")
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
		requireAbsent(t, lockFile(path))
		requireCompletedLogFailure(t, saved)
		requireResultIDs(t, saved, "git.snapshot", saved.OperationID)
		require.FileExists(t, savedBundle(dataDir, saved.OperationID))
		require.Equal(t, "saved\n", readFile(t, loose))
		requireBlockedLog(t, dataDir)
	})
	t.Run("rollback", func(t *testing.T) {
		require.NotNil(t, saved.SnapshotID)
		require.NoError(t, os.Remove(loose))
		result := Rollback(t.Context(), path, dataDir, *saved.SnapshotID)
		requireAbsent(t, lockFile(path))
		requireCompletedLogFailure(t, result)
		requireResultIDs(t, result, "git.rollback", *saved.SnapshotID)
		require.NotEqual(t, saved.OperationID, result.OperationID)
		require.Equal(t, "saved\n", readFile(t, loose))
		require.FileExists(t, savedBundle(dataDir, *saved.SnapshotID))
		requireBlockedLog(t, dataDir)
	})
}

func observeLockedFinish(t *testing.T, lock string, calls *int) resultFinisher {
	t.Helper()
	return func(storeDir string, result recovery.Result, err error) recovery.Result {
		*calls++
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
		var calls int
		finish := observeLockedFinish(t, lockFile(path), &calls)
		saved := finish.snapshot(t.Context(), path, dataDir)
		require.Equal(t, 1, calls)
		requireFailure(t, saved, "OPERATION_FAILED")
		require.Contains(t, saved.Error.Message, "operation.lock")
		require.Equal(t, "completed", saved.Effect)
		require.Equal(t, "written", saved.Log)
		requireResultIDs(t, saved, "git.snapshot", saved.OperationID)
		logged := recovery.Result{SchemaVersion: 1, OK: true, Operation: "git.snapshot", OperationID: saved.OperationID, SnapshotID: &saved.OperationID, Effect: "completed", Conflicts: []string{}, Log: "written"}
		require.Equal(t, []recovery.Result{logged}, readResultLog(t, dataDir))
		require.FileExists(t, savedBundle(dataDir, saved.OperationID))
		require.Equal(t, "saved\n", readFile(t, loose))
		requireAbsent(t, lockFile(path))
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
		var calls int
		finish := observeLockedFinish(t, lockFile(path), &calls)
		result := finish.rollback(t.Context(), path, dataDir, *saved.SnapshotID)
		require.Equal(t, 1, calls)
		requireCompletedLogFailure(t, result)
		require.Contains(t, result.Error.Message, "operation.lock")
		requireResultIDs(t, result, "git.rollback", *saved.SnapshotID)
		require.Equal(t, "saved\n", readFile(t, loose))
		require.FileExists(t, savedBundle(dataDir, *saved.SnapshotID))
		requireBlockedLog(t, dataDir)
		requireAbsent(t, lockFile(path))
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
	t.Run("MERGE_HEAD", func(t *testing.T) {
		target := markedTarget(t)
		checkPreserved := target.checkPreserved(t, 1, false)
		result := Snapshot(t.Context(), target.path, target.dataDir)
		requireRefusal(t, result, "UNSUPPORTED_TARGET")
		require.Contains(t, result.Error.Message, markerCause)
		requireResultIDs(t, result, "git.snapshot", "")
		require.Equal(t, "written", result.Log)
		require.Equal(t, []recovery.Result{result}, readResultLog(t, target.dataDir))
		requireAbsent(t, filepath.Join(target.path, ".git", "actalog"))
		checkPreserved()
	})
	for _, marker := range []string{"rebase-apply", "rebase-merge", "CHERRY_PICK_HEAD", "REVERT_HEAD", "BISECT_START", "index.lock"} {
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
		target := bareTarget(t)
		checkPreserved := target.checkPreserved(t, 0, false)
		result := Snapshot(t.Context(), target.path, target.dataDir)
		requireRefusal(t, result, "UNSUPPORTED_TARGET")
		require.Contains(t, result.Error.Message, openCause)
		requireResultIDs(t, result, "git.snapshot", "")
		require.Equal(t, "not_attempted", result.Log)
		checkPreserved()
	})
}

func TestRollbackKeepsPrimaryErrorWhenLogFails(t *testing.T) {
	path := newTestRepo(t)
	dataDir := t.TempDir()
	require.NoError(t, os.MkdirAll(logPath(dataDir), 0o700))
	result := Rollback(t.Context(), path, dataDir, callerID)
	requireRefusal(t, result, "SNAPSHOT_NOT_FOUND")
	requireResultIDs(t, result, "git.rollback", callerID)
	require.Equal(t, "failed", result.Log)
	require.Contains(t, result.Error.Message, lookupCause)
	require.Contains(t, result.Error.Message, savedBundle(dataDir, callerID))
	require.Contains(t, result.Error.Message, "local log failed")
	require.Contains(t, result.Error.Message, "log.jsonl")
	require.Contains(t, result.Next.Message, lookupCause)
	requireBlockedLog(t, dataDir)
	requireAbsent(t, filepath.Join(dataDir, "git", "snapshots"))
	requireAbsent(t, lockFile(path))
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
	target := linkedStore(t)
	require.NoError(t, os.WriteFile(filepath.Join(target.path, "file.txt"), []byte("saved\n"), 0o600))
	checkPreserved := target.checkPreserved(t, 0, false)
	result := Snapshot(t.Context(), target.path, target.dataDir)
	requireRefusal(t, result, "INVALID_INPUT")
	require.Contains(t, result.Error.Message, storeCause)
	requireResultIDs(t, result, "git.snapshot", "")
	require.Equal(t, "not_attempted", result.Log)
	requireAbsent(t, target.dataDir)
	require.Empty(t, runGit(t, target.path, "stash", "list"))
	require.Equal(t, "saved\n", readFile(t, filepath.Join(target.path, "file.txt")))
	checkPreserved()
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
	path := newTestRepo(t)
	dir := filepath.Join(path, "data")
	require.NoError(t, os.Mkdir(dir, 0o700))
	alias := filepath.Join(t.TempDir(), "alias")
	require.NoError(t, os.Symlink(dir, alias))
	t.Run("direct", func(t *testing.T) {
		target := recoveryTarget{path, filepath.Join(dir, "child")}
		checkPreserved := target.checkPreserved(t, 0, false)
		result := Snapshot(t.Context(), path, target.dataDir)
		requireRefusal(t, result, "INVALID_INPUT")
		require.Contains(t, result.Error.Message, storeCause)
		requireResultIDs(t, result, "git.snapshot", "")
		require.Equal(t, "not_attempted", result.Log)
		requireAbsent(t, target.dataDir)
		entries, err := os.ReadDir(dir)
		require.NoError(t, err)
		require.Empty(t, entries)
		checkPreserved()
	})
	for _, test := range []struct{ name, store string }{
		{"symlink", alias},
		{"missing child of symlink", filepath.Join(alias, "child")},
	} {
		t.Run(test.name, func(t *testing.T) {
			result := Snapshot(t.Context(), path, test.store)
			requireRefusal(t, result, "INVALID_INPUT")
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
	requireRefusal(t, result, "UNSUPPORTED_TARGET")
	target, err := os.Readlink(filepath.Join(path, "link"))
	require.NoError(t, err)
	require.Equal(t, "another.txt", target)
}

func heldLinkedTarget(t *testing.T) (recoveryTarget, recovery.Result) {
	t.Helper()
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
	require.Equal(t, []recovery.Result{saved}, readResultLog(t, dataDir))
	return recoveryTarget{linked, dataDir}, saved
}

func TestLinkedWorktreeUsesCommonOperationLock(t *testing.T) {
	t.Run("snapshot", func(t *testing.T) {
		target, saved := heldLinkedTarget(t)
		checkPreserved := target.checkPreserved(t, 1, false)
		capture := Snapshot(t.Context(), target.path, target.dataDir)
		requireRefusal(t, capture, "LOCK_HELD")
		require.Contains(t, capture.Error.Message, "cannot acquire operation lock")
		require.Contains(t, capture.Error.Message, filepath.Join(target.commonDir(t), "actalog", "operation.lock"))
		requireResultIDs(t, capture, "git.snapshot", "")
		require.Equal(t, "written", capture.Log)
		require.Equal(t, []recovery.Result{saved, capture}, readResultLog(t, target.dataDir))
		bundles, err := os.ReadDir(filepath.Join(target.dataDir, "git", "snapshots"))
		require.NoError(t, err)
		require.Len(t, bundles, 1)
		checkPreserved()
	})
	t.Run("rollback", func(t *testing.T) {
		target, saved := heldLinkedTarget(t)
		checkPreserved := target.checkPreserved(t, 1, false)
		restored := Rollback(t.Context(), target.path, target.dataDir, *saved.SnapshotID)
		requireRefusal(t, restored, "LOCK_HELD")
		requireAbsent(t, filepath.Join(target.path, "loose.txt"))
		require.Contains(t, restored.Error.Message, "cannot acquire operation lock")
		require.Contains(t, restored.Error.Message, filepath.Join(target.commonDir(t), "actalog", "operation.lock"))
		requireResultIDs(t, restored, "git.rollback", *saved.SnapshotID)
		require.Equal(t, "written", restored.Log)
		require.Equal(t, []recovery.Result{saved, restored}, readResultLog(t, target.dataDir))
		checkPreserved()
	})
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
