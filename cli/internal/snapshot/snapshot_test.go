package snapshot

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func newTestRepo(t *testing.T) (string, func(...string) string) {
	t.Helper()
	path := t.TempDir()
	git := func(args ...string) string {
		t.Helper()
		//nolint:gosec // Test arguments address only the fresh temporary repository.
		command := exec.CommandContext(t.Context(), "git", append([]string{"-C", path}, args...)...)
		output, err := command.CombinedOutput()
		require.NoError(t, err, "%s", output)
		return string(output)
	}
	git("init", "-b", "main")
	git("config", "user.name", "Test")
	git("config", "user.email", "test@example.invalid")
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("first\n"), 0o600))
	git("add", ".")
	git("commit", "-m", "first")
	require.NoError(t, os.WriteFile(filepath.Join(path, "second.txt"), []byte("second\n"), 0o600))
	git("add", ".")
	git("commit", "-m", "second")
	return path, git
}

func TestRollbackRestoresSeparateStates(t *testing.T) {
	path, git := newTestRepo(t)
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("staged\n"), 0o600))
	git("add", "file.txt")
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("unstaged\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "loose.txt"), []byte("keep\n"), 0o600))
	head, branch, staged := git("rev-parse", "HEAD"), git("symbolic-ref", "HEAD"), git("diff", "--cached")
	//nolint:gosec // Read only the fresh temporary test repository.
	indexBefore, err := os.ReadFile(filepath.Join(path, ".git", "index"))
	require.NoError(t, err)
	record, err := Snapshot(t.Context(), path, nil)
	require.NoError(t, err)
	//nolint:gosec // Read only the fresh temporary test repository.
	indexAfter, err := os.ReadFile(filepath.Join(path, ".git", "index"))
	require.NoError(t, err)
	require.Equal(t, indexBefore, indexAfter)
	git("reset", "--hard", "HEAD~1")
	require.NoError(t, os.Remove(filepath.Join(path, "file.txt")))
	require.NoError(t, os.WriteFile(filepath.Join(path, "junk.txt"), []byte("junk"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "loose.txt"), []byte("bad"), 0o600))
	git("add", ".")
	result, err := Rollback(t.Context(), path, record.ID)
	require.NoError(t, err)
	require.Equal(t, "completed", result.Effect)
	require.Equal(t, head, git("rev-parse", "HEAD"))
	require.Equal(t, branch, git("symbolic-ref", "HEAD"))
	require.Equal(t, staged, git("diff", "--cached"))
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
	path, git := newTestRepo(t)
	before := git("status", "--porcelain=v1") + git("rev-parse", "HEAD") + git("write-tree")
	result, err := Rollback(t.Context(), path, strings.Repeat("a", 32))
	require.ErrorContains(t, err, "snapshot")
	require.Equal(t, "none", result.Effect)
	require.Equal(t, before, git("status", "--porcelain=v1")+git("rev-parse", "HEAD")+git("write-tree"))
}

func TestRollbackTwiceRestoresSameState(t *testing.T) {
	path, git := newTestRepo(t)
	record, err := Snapshot(t.Context(), path, nil)
	require.NoError(t, err)
	git("reset", "--hard", "HEAD~1")
	_, err = Rollback(t.Context(), path, record.ID)
	require.NoError(t, err)
	before := git("status", "--porcelain=v1") + git("rev-parse", "HEAD") + git("write-tree")
	_, err = Rollback(t.Context(), path, record.ID)
	require.NoError(t, err)
	require.Equal(t, before, git("status", "--porcelain=v1")+git("rev-parse", "HEAD")+git("write-tree"))
}

func TestIgnoredSelectionAndRawBytes(t *testing.T) {
	path, git := newTestRepo(t)
	require.NoError(t, os.WriteFile(filepath.Join(path, ".gitignore"), []byte("*.secret\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "bedrock.yaml"), []byte("snapshot:\n  include_ignored:\n    - keep.secret\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "keep.secret"), []byte("saved\r\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "outside.secret"), []byte("outside"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, ".gitattributes"), []byte("*.txt filter=case\n"), 0o600))
	git("config", "filter.case.smudge", "tr a-z A-Z")
	record, err := Snapshot(context.Background(), path, nil)
	require.NoError(t, err)
	require.NoError(t, os.WriteFile(filepath.Join(path, "keep.secret"), []byte("changed"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(path, "outside.secret"), []byte("untouched"), 0o600))
	_, err = Rollback(t.Context(), path, record.ID)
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
	path, git := newTestRepo(t)
	head := git("rev-parse", "HEAD")
	record, err := Snapshot(t.Context(), path, nil)
	require.NoError(t, err)
	logPath := filepath.Join(path, ".git", "bedrock", "log.jsonl")
	require.NoError(t, os.Remove(logPath))
	require.NoError(t, os.Mkdir(logPath, directoryMode))
	git("reset", "--hard", "HEAD~1")
	result, err := Rollback(t.Context(), path, record.ID)
	require.ErrorContains(t, err, "the change took effect")
	require.False(t, result.OK)
	require.Equal(t, "completed", result.Effect)
	require.Equal(t, "failed", result.Log)
	require.Equal(t, head, git("rev-parse", "HEAD"))
}

func TestSnapshotRejectsOperationLock(t *testing.T) {
	path, git := newTestRepo(t)
	_, err := Snapshot(t.Context(), path, nil)
	require.NoError(t, err)
	require.NoError(t, os.WriteFile(filepath.Join(path, lockPath), []byte("active"), privateMode))
	before := git("rev-parse", "HEAD") + git("status", "--porcelain=v1")
	record, err := Snapshot(t.Context(), path, nil)
	require.ErrorContains(t, err, "operation lock")
	require.Equal(t, "none", record.Result.Effect)
	require.Equal(t, before, git("rev-parse", "HEAD")+git("status", "--porcelain=v1"))
	require.FileExists(t, filepath.Join(path, lockPath))
}
