package snapshot

import (
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func runGit(t *testing.T, path string, args ...string) string {
	t.Helper()
	//nolint:gosec // Test arguments address only the fresh temporary repository.
	command := exec.CommandContext(t.Context(), "git", append([]string{"-C", path}, args...)...)
	output, err := command.CombinedOutput()
	require.NoError(t, err, "%s", output)
	return string(output)
}

func newTestRepo(t *testing.T) string {
	t.Helper()
	path := t.TempDir()
	runGit(t, path, "init", "-b", "main")
	runGit(t, path, "config", "user.name", "Test")
	runGit(t, path, "config", "user.email", "test@example.invalid")
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("first\n"), 0o600))
	runGit(t, path, "add", ".")
	runGit(t, path, "commit", "-m", "first")
	require.NoError(t, os.WriteFile(filepath.Join(path, "second.txt"), []byte("second\n"), 0o600))
	runGit(t, path, "add", ".")
	runGit(t, path, "commit", "-m", "second")
	return path
}

func TestRollbackRestoresSeparateStates(t *testing.T) {
	path := newTestRepo(t)
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("staged\n"), 0o600))
	runGit(t, path, "add", "file.txt")
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("unstaged\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "loose.txt"), []byte("keep\n"), 0o600))
	head, branch, staged := runGit(t, path, "rev-parse", "HEAD"), runGit(t, path, "symbolic-ref", "HEAD"), runGit(t, path, "diff", "--cached")
	//nolint:gosec // Read only the fresh temporary test repository.
	indexBefore, err := os.ReadFile(filepath.Join(path, ".git", "index"))
	require.NoError(t, err)
	record, err := Snapshot(t.Context(), path, nil)
	require.NoError(t, err)
	//nolint:gosec // Read only the fresh temporary test repository.
	indexAfter, err := os.ReadFile(filepath.Join(path, ".git", "index"))
	require.NoError(t, err)
	require.Equal(t, indexBefore, indexAfter)
	runGit(t, path, "reset", "--hard", "HEAD~1")
	require.NoError(t, os.Remove(filepath.Join(path, "file.txt")))
	require.NoError(t, os.WriteFile(filepath.Join(path, "junk.txt"), []byte("junk"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "loose.txt"), []byte("bad"), 0o600))
	runGit(t, path, "add", ".")
	result, err := Rollback(t.Context(), path, record.SnapshotID)
	require.NoError(t, err)
	require.Equal(t, "completed", result.Effect)
	require.Equal(t, head, runGit(t, path, "rev-parse", "HEAD"))
	require.Equal(t, branch, runGit(t, path, "symbolic-ref", "HEAD"))
	require.Equal(t, staged, runGit(t, path, "diff", "--cached"))
	//nolint:gosec // Read only the fresh temporary test repository.
	content, err := os.ReadFile(filepath.Join(path, "file.txt"))
	require.NoError(t, err)
	require.Equal(t, "unstaged\n", string(content))
	//nolint:gosec // Read only the fresh temporary test repository.
	content, err = os.ReadFile(filepath.Join(path, "loose.txt"))
	require.NoError(t, err)
	require.Equal(t, "keep\n", string(content))
	require.FileExists(t, filepath.Join(path, "second.txt"))
	require.NoFileExists(t, filepath.Join(path, "junk.txt"))
}

func TestUnknownSnapshotDoesNotChangeRepository(t *testing.T) {
	path := newTestRepo(t)
	before := runGit(t, path, "status", "--porcelain=v1") + runGit(t, path, "rev-parse", "HEAD") + runGit(t, path, "write-tree")
	result, err := Rollback(t.Context(), path, strings.Repeat("a", 32))
	require.ErrorContains(t, err, "snapshot")
	require.Equal(t, "none", result.Effect)
	require.Equal(t, before, runGit(t, path, "status", "--porcelain=v1")+runGit(t, path, "rev-parse", "HEAD")+runGit(t, path, "write-tree"))
}

func TestRollbackTwiceRestoresSameState(t *testing.T) {
	path := newTestRepo(t)
	record, err := Snapshot(t.Context(), path, nil)
	require.NoError(t, err)
	require.Equal(t, record.OperationID, record.SnapshotID)
	runGit(t, path, "reset", "--hard", "HEAD~1")
	_, err = Rollback(t.Context(), path, record.SnapshotID)
	require.NoError(t, err)
	before := runGit(t, path, "status", "--porcelain=v1") + runGit(t, path, "rev-parse", "HEAD") + runGit(t, path, "write-tree")
	_, err = Rollback(t.Context(), path, record.SnapshotID)
	require.NoError(t, err)
	require.Equal(t, before, runGit(t, path, "status", "--porcelain=v1")+runGit(t, path, "rev-parse", "HEAD")+runGit(t, path, "write-tree"))
}

func TestIgnoredSelectionAndRawBytes(t *testing.T) {
	path := newTestRepo(t)
	require.NoError(t, os.WriteFile(filepath.Join(path, ".gitignore"), []byte("*.secret\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "bedrock.yaml"), []byte("snapshot:\n  include_ignored:\n    - keep.secret\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "keep.secret"), []byte("saved\r\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "outside.secret"), []byte("outside"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, ".gitattributes"), []byte("*.txt filter=case\n"), 0o600))
	runGit(t, path, "config", "filter.case.smudge", "tr a-z A-Z")
	record, err := Snapshot(context.Background(), path, nil)
	require.NoError(t, err)
	require.NoError(t, os.WriteFile(filepath.Join(path, "keep.secret"), []byte("changed"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "outside.secret"), []byte("untouched"), 0o600))
	_, err = Rollback(t.Context(), path, record.SnapshotID)
	require.NoError(t, err)
	//nolint:gosec // Read only the fresh temporary test repository.
	content, err := os.ReadFile(filepath.Join(path, "keep.secret"))
	require.NoError(t, err)
	require.Equal(t, "saved\r\n", string(content))
	//nolint:gosec // Read only the fresh temporary test repository.
	content, err = os.ReadFile(filepath.Join(path, "outside.secret"))
	require.NoError(t, err)
	require.Equal(t, "untouched", string(content))
	//nolint:gosec // Read only the fresh temporary test repository.
	content, err = os.ReadFile(filepath.Join(path, "file.txt"))
	require.NoError(t, err)
	require.Equal(t, "first\n", string(content))
}

func TestRollbackReportsCompletedChangeWhenLogFails(t *testing.T) {
	path := newTestRepo(t)
	head := runGit(t, path, "rev-parse", "HEAD")
	record, err := Snapshot(t.Context(), path, nil)
	require.NoError(t, err)
	logPath := filepath.Join(path, ".git", "bedrock", "log.jsonl")
	require.NoError(t, os.Remove(logPath))
	require.NoError(t, os.Mkdir(logPath, directoryMode))
	runGit(t, path, "reset", "--hard", "HEAD~1")
	result, err := Rollback(t.Context(), path, record.SnapshotID)
	require.ErrorContains(t, err, "the change took effect")
	require.False(t, result.OK)
	require.Equal(t, "completed", result.Effect)
	require.Equal(t, "failed", result.Log)
	require.Equal(t, head, runGit(t, path, "rev-parse", "HEAD"))
}

func TestRollbackRestoresExecutableAndSymlink(t *testing.T) {
	path := newTestRepo(t)
	require.NoError(t, os.WriteFile(filepath.Join(path, "executable"), []byte("saved executable\n"), 0o600))
	//nolint:gosec // The fixture must be executable to test restoration of mode 0755.
	require.NoError(t, os.Chmod(filepath.Join(path, "executable"), 0o755))
	require.NoError(t, os.Symlink("file.txt", filepath.Join(path, "link")))
	saved, err := Snapshot(t.Context(), path, nil)
	require.NoError(t, err)
	require.NoError(t, os.Chmod(filepath.Join(path, "executable"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "executable"), []byte("changed\n"), 0o600))
	require.NoError(t, os.Remove(filepath.Join(path, "link")))
	require.NoError(t, os.Symlink("second.txt", filepath.Join(path, "link")))
	result, err := Rollback(t.Context(), path, saved.SnapshotID)
	require.NoError(t, err)
	require.Equal(t, "completed", result.Effect)
	info, err := os.Stat(filepath.Join(path, "executable"))
	require.NoError(t, err)
	require.Equal(t, os.FileMode(0o755), info.Mode().Perm())
	//nolint:gosec // Read only the fresh temporary test repository.
	content, err := os.ReadFile(filepath.Join(path, "executable"))
	require.NoError(t, err)
	require.Equal(t, "saved executable\n", string(content))
	info, err = os.Lstat(filepath.Join(path, "link"))
	require.NoError(t, err)
	require.NotZero(t, info.Mode()&os.ModeSymlink)
	target, err := os.Readlink(filepath.Join(path, "link"))
	require.NoError(t, err)
	require.Equal(t, "file.txt", target)
}

func TestRollbackRestoresSelectedDirectory(t *testing.T) {
	path := newTestRepo(t)
	require.NoError(t, os.WriteFile(filepath.Join(path, ".gitignore"), []byte("selected/\n*.secret\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "bedrock.yaml"), []byte("snapshot:\n  include_ignored:\n    - selected\n"), 0o600))
	require.NoError(t, os.Mkdir(filepath.Join(path, "selected"), 0o700))
	require.NoError(t, os.WriteFile(filepath.Join(path, "selected", "modified"), []byte("saved\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "selected", "deleted"), []byte("restore\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "outside.secret"), []byte("outside\n"), 0o600))
	saved, err := Snapshot(t.Context(), path, nil)
	require.NoError(t, err)
	require.NoError(t, os.WriteFile(filepath.Join(path, "selected", "modified"), []byte("changed\n"), 0o600))
	require.NoError(t, os.Remove(filepath.Join(path, "selected", "deleted")))
	require.NoError(t, os.WriteFile(filepath.Join(path, "selected", "created"), []byte("remove\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "outside.secret"), []byte("untouched\n"), 0o600))
	result, err := Rollback(t.Context(), path, saved.SnapshotID)
	require.NoError(t, err)
	require.Equal(t, "completed", result.Effect)
	//nolint:gosec // Read only the fresh temporary test repository.
	content, err := os.ReadFile(filepath.Join(path, "selected", "modified"))
	require.NoError(t, err)
	require.Equal(t, "saved\n", string(content))
	//nolint:gosec // Read only the fresh temporary test repository.
	content, err = os.ReadFile(filepath.Join(path, "selected", "deleted"))
	require.NoError(t, err)
	require.Equal(t, "restore\n", string(content))
	require.NoFileExists(t, filepath.Join(path, "selected", "created"))
	//nolint:gosec // Read only the fresh temporary test repository.
	content, err = os.ReadFile(filepath.Join(path, "outside.secret"))
	require.NoError(t, err)
	require.Equal(t, "untouched\n", string(content))
}

func TestRollbackRecordCannotExpandIgnoredScope(t *testing.T) {
	path := newTestRepo(t)
	require.NoError(t, os.WriteFile(filepath.Join(path, ".gitignore"), []byte("*.secret\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "outside.secret"), []byte("untouched\n"), 0o600))
	saved, err := Snapshot(t.Context(), path, nil)
	require.NoError(t, err)
	recordPath := filepath.Join(path, storePath, "snapshots", saved.SnapshotID+".json")
	//nolint:gosec // Read only the fresh temporary test repository.
	data, err := os.ReadFile(recordPath)
	require.NoError(t, err)
	var record struct {
		Record
		IncludeIgnored []Selection `json:"include_ignored"`
	}
	require.NoError(t, json.Unmarshal(data, &record))
	record.IncludeIgnored = []Selection{{Path: "outside.secret"}}
	data, err = json.Marshal(record)
	require.NoError(t, err)
	require.NoError(t, os.WriteFile(recordPath, data, 0o600))
	result, err := Rollback(t.Context(), path, saved.SnapshotID)
	require.NoError(t, err)
	require.Equal(t, "completed", result.Effect)
	//nolint:gosec // Read only the fresh temporary test repository.
	content, err := os.ReadFile(filepath.Join(path, "outside.secret"))
	require.NoError(t, err)
	require.Equal(t, "untouched\n", string(content))
}

func TestSnapshotRejectsOperationLock(t *testing.T) {
	path := newTestRepo(t)
	_, err := Snapshot(t.Context(), path, nil)
	require.NoError(t, err)
	require.NoError(t, os.WriteFile(filepath.Join(path, lockPath), []byte("active"), privateMode))
	before := runGit(t, path, "rev-parse", "HEAD") + runGit(t, path, "status", "--porcelain=v1")
	record, err := Snapshot(t.Context(), path, nil)
	require.ErrorContains(t, err, "operation lock")
	require.Equal(t, "none", record.Effect)
	require.Equal(t, before, runGit(t, path, "rev-parse", "HEAD")+runGit(t, path, "status", "--porcelain=v1"))
	require.FileExists(t, filepath.Join(path, lockPath))
}
