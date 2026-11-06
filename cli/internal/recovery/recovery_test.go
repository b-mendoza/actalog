package recovery

import (
	"bytes"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestInvalidIDsAreRejected(t *testing.T) {
	for _, id := range []string{"", "../record", "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", "0123456789abcdef0123456789abcdeg", "01234567-89ab-1def-8123-456789abcdef", "01234567-89ab-4def-7123-456789abcdef", "0123456789ab4def8123456789abcdef", "01234567-89AB-4DEF-8123-456789ABCDEF"} {
		require.False(t, ValidID(id))
	}
	require.True(t, ValidID("01234567-89ab-4def-8123-456789abcdef"))
}

func TestLogFailureReportsCompletedChange(t *testing.T) {
	store := t.TempDir()
	require.NoError(t, os.Mkdir(filepath.Join(store, "log.jsonl"), 0o700))
	result := Finish(store, Result{Operation: "snapshot", Effect: "completed"}, nil)
	require.NotNil(t, result.Error)
	require.Contains(t, result.Error.Message, "local log failed")
	require.Equal(t, "failed", result.Log)
	require.False(t, result.OK)
	require.Equal(t, "LOG_FAILED", result.Error.Code)
	require.Equal(t, "completed", result.Effect)
}

func TestLogRejectsSymlinkedDataDirectory(t *testing.T) {
	base := t.TempDir()
	target := filepath.Join(base, "target")
	require.NoError(t, os.Mkdir(target, 0o700))
	dataDir := filepath.Join(base, "data")
	require.NoError(t, os.Symlink(target, dataDir))
	result := Finish(filepath.Join(dataDir, "git"), New("git.rollback"), nil)
	require.False(t, result.OK)
	require.Equal(t, "failed", result.Log)
	require.NotNil(t, result.Error)
	require.Equal(t, "LOG_FAILED", result.Error.Code)
	require.NoDirExists(t, filepath.Join(target, "git"))
}

func TestFinishRetainsCleanupErrorWithCommandError(t *testing.T) {
	store := filepath.Join(t.TempDir(), "git")
	primary := errors.New("stash apply failed")
	cleanup := errors.New("remove operation.lock: permission denied")
	attempt := New("git.rollback").Fail("MERGE_CONFLICTS", primary)
	attempt.Next = &Next{Action: "resolve_conflicts", Message: "Inspect conflicts before retrying."}

	result := Finish(store, attempt, errors.Join(primary, cleanup))

	require.False(t, result.OK)
	require.NotNil(t, result.Error)
	require.Equal(t, "MERGE_CONFLICTS", result.Error.Code)
	require.Contains(t, result.Error.Message, primary.Error())
	require.Contains(t, result.Error.Message, cleanup.Error())
	require.Equal(t, attempt.Next, result.Next)
	require.Equal(t, "written", result.Log)
	root, err := os.OpenRoot(store)
	require.NoError(t, err)
	data, err := root.ReadFile("log.jsonl")
	require.NoError(t, root.Close())
	require.NoError(t, err)
	var logged []Result
	for line := range bytes.SplitSeq(bytes.TrimSpace(data), []byte{'\n'}) {
		var entry Result
		require.NoError(t, json.Unmarshal(line, &entry))
		logged = append(logged, entry)
	}
	require.Equal(t, []Result{result}, logged)
}

func TestFinishDoesNotDuplicateRecordedError(t *testing.T) {
	store := filepath.Join(t.TempDir(), "git")
	primary := errors.New("stash apply failed")
	attempt := New("git.rollback").Fail("MERGE_CONFLICTS", primary)

	result := Finish(store, attempt, primary)

	require.False(t, result.OK)
	require.NotNil(t, result.Error)
	require.Equal(t, primary.Error(), result.Error.Message)
	require.Equal(t, "written", result.Log)
	root, err := os.OpenRoot(store)
	require.NoError(t, err)
	data, err := root.ReadFile("log.jsonl")
	require.NoError(t, root.Close())
	require.NoError(t, err)
	var logged Result
	require.NoError(t, json.Unmarshal(data, &logged))
	require.Equal(t, result, logged)
}

func TestCompletedOperationAndLogSucceed(t *testing.T) {
	dataDir := t.TempDir()
	require.NoError(t, os.Chmod(dataDir, 0o755)) //nolint:gosec // The test starts from a shared data directory to prove that logging makes it private.
	store := filepath.Join(dataDir, "postgres")
	attempt := New("pg.snapshot")
	attempt.Effect = "completed"
	id := attempt.OperationID
	attempt.SnapshotID = &id
	result := Finish(store, attempt, nil)
	require.Nil(t, result.Error)
	require.True(t, result.OK)
	require.Nil(t, result.Next)
	require.Equal(t, "written", result.Log)
	root, err := os.OpenRoot(store)
	require.NoError(t, err)
	data, err := root.ReadFile("log.jsonl")
	require.NoError(t, root.Close())
	require.NoError(t, err)
	var logged Result
	require.NoError(t, json.Unmarshal(data, &logged))
	require.Equal(t, result, logged)
	info, err := os.Stat(dataDir)
	require.NoError(t, err)
	require.Equal(t, os.FileMode(0o700), info.Mode().Perm())
}
