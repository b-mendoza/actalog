package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"maps"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"slices"
	"strings"
	"syscall"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"actalog/internal/bindings"
	"actalog/internal/capture"
	"actalog/internal/recovery"
)

func TestInternalCaptureDoesNotConstructHealth(t *testing.T) {
	t.Setenv("PORT", "0")
	t.Setenv("POSTHOG_PROJECT_TOKEN", "phc_synthetic_project_token")
	var output bytes.Buffer
	require.Equal(t, 1, dispatch(t.Context(), []string{"--capture-owner"}, &output, forbidStartup(t)))
	require.Empty(t, output.String())
}

func TestNewServerHandlesCORSPreflight(t *testing.T) {
	t.Parallel()

	server := newServer(0, slog.New(slog.DiscardHandler))
	request := httptest.NewRequest(http.MethodOptions, "/api/health", http.NoBody)
	recorder := httptest.NewRecorder()
	server.Handler.ServeHTTP(recorder, request)

	require.Equal(t, http.StatusNoContent, recorder.Code)
	require.Equal(t, "*", recorder.Header().Get("Access-Control-Allow-Origin"))
	require.Contains(t, recorder.Header().Get("Access-Control-Allow-Methods"), http.MethodOptions)
}

func TestRequestErrorLogsReceiveValidatedAnalyticsBindings(t *testing.T) {
	t.Parallel()
	logs := &contextLogHandler{Handler: slog.DiscardHandler}
	server := newServer(0, slog.New(logs))
	request := httptest.NewRequest(http.MethodGet, "/api/health", http.NoBody)
	request.Header.Set("X-POSTHOG-DISTINCT-ID", "browser-id")
	request.Header.Set("X-POSTHOG-SESSION-ID", "browser-session")

	require.Panics(t, func() {
		server.Handler.ServeHTTP(&panicResponseWriter{ResponseRecorder: httptest.NewRecorder()}, request)
	})

	require.Equal(t, []requestErrorLogRecord{
		{Message: "request completed", DistinctID: "browser-id", SessionID: "browser-session"},
	}, logs.records)
}

type requestErrorLogRecord struct {
	Message    string
	DistinctID string
	SessionID  string
}

type contextLogHandler struct {
	slog.Handler
	records []requestErrorLogRecord
}

func (*contextLogHandler) Enabled(context.Context, slog.Level) bool { return true }

func (observer *contextLogHandler) Handle(ctx context.Context, record slog.Record) error {
	if record.Level >= slog.LevelError {
		requestBindings, _ := bindings.FromContext(ctx)
		observer.records = append(observer.records, requestErrorLogRecord{
			Message:    record.Message,
			DistinctID: requestBindings.PostHogDistinctID,
			SessionID:  requestBindings.PostHogSessionID,
		})
	}
	return nil
}

type panicResponseWriter struct{ *httptest.ResponseRecorder }

func (*panicResponseWriter) Write([]byte) (int, error) { panic("response write panic") }

func TestReachabilityLogsResponseWriteFailure(t *testing.T) {
	t.Parallel()

	responseWriteErr := errors.New("response write failure sentinel")
	writer := &failingResponseWriter{ResponseRecorder: httptest.NewRecorder(), err: responseWriteErr}
	var logs bytes.Buffer
	server := newServer(0, slog.New(slog.NewJSONHandler(&logs, nil)))
	request := httptest.NewRequest(http.MethodGet, "/api/health", http.NoBody)

	server.Handler.ServeHTTP(writer, request)

	require.Equal(t, []startupLogRecord{
		{Level: "INFO", Message: "request started"},
		{Level: "ERROR", Message: "could not write JSON response", Error: responseWriteErr.Error()},
		{Level: "INFO", Message: "request completed"},
	}, readStartupLogs(t, logs.Bytes()))
}

type failingResponseWriter struct {
	*httptest.ResponseRecorder
	err error
}

func (writer *failingResponseWriter) Write([]byte) (int, error) {
	return 0, writer.err
}

func TestDispatchUsageSkipsConfiguration(t *testing.T) {
	t.Setenv("PORT", "invalid")
	t.Setenv("POSTHOG_PROJECT_TOKEN", "invalid_synthetic_credential")
	t.Setenv("ACTALOG_DATA_DIR", "relative")
	for _, args := range [][]string{nil, {"serve", "extra"}, {"unknown"}} {
		t.Run(fmt.Sprint(args), func(t *testing.T) {
			var output bytes.Buffer
			require.Equal(t, 1, dispatch(t.Context(), args, &output, forbidStartup(t)))
			assertUsageResult(t, output.Bytes())
		})
	}
}

func TestDispatchUsageRejectsUnsupportedSignatures(t *testing.T) {
	t.Setenv("PORT", "8080")
	t.Setenv("POSTHOG_PROJECT_TOKEN", "phc_synthetic_project_token")
	t.Setenv("ACTALOG_DATA_DIR", t.TempDir())
	for _, args := range [][]string{
		{"snapshot", "--include-ignored", "secret"},
		{"snapshot", "extra"},
		{"rollback"},
		{"pg"},
		{"pg", "unknown"},
		{"pg", "rollback"},
	} {
		t.Run(fmt.Sprint(args), func(t *testing.T) {
			var output bytes.Buffer
			require.Equal(t, 1, dispatch(t.Context(), args, &output, forbidStartup(t)))
			assertUsageResult(t, output.Bytes())
		})
	}
}

func TestDispatchReportsLocalConfigurationFailure(t *testing.T) {
	t.Setenv("PORT", "8080")
	t.Setenv("POSTHOG_PROJECT_TOKEN", "phc_synthetic_project_token")
	t.Setenv("ACTALOG_DATA_DIR", "relative")
	var output bytes.Buffer
	require.Equal(t, 1, dispatch(t.Context(), []string{"snapshot"}, &output, forbidStartup(t)))
	result := decodeDispatchResult(t, output.Bytes())
	require.Equal(t, "usage", result.Operation)
	require.False(t, result.OK)
	require.NotNil(t, result.Error)
	require.Equal(t, "INVALID_INPUT", result.Error.Code)
	require.Contains(t, result.Error.Message, "DataDir")
	require.NotContains(t, output.String(), "phc_synthetic_project_token")
	require.Equal(t, "none", result.Effect)
}

func TestDispatchPostgresCommandsStayLocal(t *testing.T) {
	t.Setenv("PORT", "invalid")
	t.Setenv("POSTHOG_PROJECT_TOKEN", "invalid_synthetic_credential")
	t.Setenv("ACTALOG_DATA_DIR", t.TempDir())
	for _, testCase := range []struct {
		args       []string
		operation  string
		snapshotID *string
	}{
		{args: []string{"pg", "snapshot"}, operation: "pg.snapshot"},
		{args: []string{"pg", "rollback", dispatchSnapshotID}, operation: "pg.rollback", snapshotID: new(dispatchSnapshotID)},
	} {
		t.Run(testCase.operation, func(t *testing.T) {
			var output bytes.Buffer
			require.Equal(t, 1, dispatch(t.Context(), testCase.args, &output, forbidStartup(t)))
			result := decodeDispatchResult(t, output.Bytes())
			require.Equal(t, testCase.operation, result.Operation)
			require.False(t, result.OK)
			require.NotNil(t, result.Error)
			require.Equal(t, "INVALID_INPUT", result.Error.Code)
			require.Equal(t, "none", result.Effect)
			require.Equal(t, "written", result.Log)
			require.Equal(t, testCase.snapshotID, result.SnapshotID)
		})
	}
}

func TestDispatchServeValidatesHealthConfiguration(t *testing.T) {
	t.Setenv("PORT", "0")
	t.Setenv("POSTHOG_PROJECT_TOKEN", "phc_synthetic_project_token")
	var output bytes.Buffer
	require.Equal(t, 1, dispatch(t.Context(), []string{"serve"}, &output, forbidStartup(t)))
	records := readStartupLogs(t, output.Bytes())
	require.Len(t, records, 1)
	require.Contains(t, records[0].Error, "invalid configuration")
	require.Contains(t, records[0].Error, "Port")
	require.Equal(t, []startupLogRecord{{Level: "ERROR", Message: "actalog stopped", Error: records[0].Error}}, records)
	require.NotContains(t, output.String(), "phc_synthetic_project_token")
}

func TestDispatchResultWireContract(t *testing.T) {
	var output bytes.Buffer
	dispatch(t.Context(), nil, &output, forbidStartup(t))
	var wire map[string]json.RawMessage
	require.NoError(t, json.Unmarshal(output.Bytes(), &wire))
	keys := []string{"schema_version", "ok", "operation", "operation_id", "snapshot_id", "effect", "error", "conflicts", "log", "next"}
	require.ElementsMatch(t, keys, slices.Collect(maps.Keys(wire)))
	require.Equal(t, "false", string(wire["ok"]))
	require.Equal(t, "1", string(wire["schema_version"]))
	require.Regexp(t, `^"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}"$`, string(wire["operation_id"]))
	require.Equal(t, "null", string(wire["snapshot_id"]))
	require.Equal(t, "[]", string(wire["conflicts"]))
}

func decodeDispatchResult(t *testing.T, output []byte) recovery.Result {
	t.Helper()
	var result recovery.Result
	require.NoError(t, json.Unmarshal(output, &result))
	return result
}

func assertUsageResult(t *testing.T, output []byte) {
	t.Helper()
	result := decodeDispatchResult(t, output)
	require.Equal(t, "usage", result.Operation)
	require.False(t, result.OK)
	require.NotNil(t, result.Error)
	require.Equal(t, "INVALID_INPUT", result.Error.Code)
	require.Contains(t, result.Error.Message, "serve")
	require.NotContains(t, string(output), "synthetic_credential")
	require.NotContains(t, string(output), "phc_synthetic_project_token")
	require.Nil(t, result.SnapshotID)
	require.Empty(t, result.Conflicts)
	require.Equal(t, "none", result.Effect)
	require.Equal(t, "not_attempted", result.Log)
	require.NotNil(t, result.Next)
	require.Equal(t, "correct_input", result.Next.Action)
}

func forbidStartup(t *testing.T) startupDependencies {
	t.Helper()
	return startupDependencies{
		newTelemetry: func(context.Context, string, *slog.Logger) (healthRuntime, error) {
			t.Errorf("local dispatch constructed telemetry")
			return healthRuntime{}, errors.New("forbidden telemetry construction")
		},
		runHTTP: func(context.Context, *http.Server, *slog.Logger) error {
			t.Errorf("local dispatch started HTTP")
			return errors.New("forbidden HTTP startup")
		},
	}
}

type startupLogRecord struct {
	Level   string `json:"level"`
	Message string `json:"msg"`
	Error   string `json:"error"`
}

func readStartupLogs(t *testing.T, output []byte) []startupLogRecord {
	t.Helper()
	var records []startupLogRecord
	for line := range bytes.Lines(output) {
		var record startupLogRecord
		require.NoError(t, json.Unmarshal(line, &record))
		records = append(records, record)
	}
	return records
}

func TestDispatchSnapshotAndRollbackStayLocal(t *testing.T) {
	repo, dataDir := newDispatchRepository(t), t.TempDir()
	t.Setenv("ACTALOG_DATA_DIR", dataDir)
	t.Setenv("POSTHOG_PROJECT_TOKEN", "phc_synthetic_project_token")
	t.Setenv("PORT", "invalid")
	file := filepath.Join(repo, "file.txt")
	require.NoError(t, os.WriteFile(file, []byte("saved\n"), 0o600))
	lock := filepath.Join(repo, ".git", "actalog", "operation.lock")
	logPath := filepath.Join(dataDir, "git", "log.jsonl")
	var snapshotOutput bytes.Buffer
	require.Equal(t, 0, dispatch(t.Context(), []string{"snapshot", "--repo", repo}, &snapshotOutput, forbidStartup(t)))
	captured := decodeDispatchResult(t, snapshotOutput.Bytes())
	requireDispatchAbsent(t, lock)
	require.True(t, captured.OK)
	require.Equal(t, "git.snapshot", captured.Operation)
	require.Equal(t, "completed", captured.Effect)
	require.Equal(t, "written", captured.Log)
	require.Nil(t, captured.Error)
	require.Nil(t, captured.Next)
	require.NotNil(t, captured.SnapshotID)
	require.Equal(t, captured.OperationID, *captured.SnapshotID)
	require.FileExists(t, filepath.Join(dataDir, "git", "snapshots", *captured.SnapshotID+".bundle"))
	require.Equal(t, "saved\n", string(readDispatchFile(t, file)))
	require.Equal(t, []recovery.Result{captured}, dispatchLogRecords(t, readDispatchFile(t, logPath)))
	require.NotContains(t, snapshotOutput.String(), "phc_synthetic_project_token")
	t.Run("rollback", func(t *testing.T) {
		require.NoError(t, os.WriteFile(file, []byte("base\n"), 0o600))
		var rollbackOutput bytes.Buffer
		require.Equal(t, 0, dispatch(t.Context(), []string{"rollback", "--repo", repo, *captured.SnapshotID}, &rollbackOutput, forbidStartup(t)))
		requireDispatchAbsent(t, lock)
		restored := decodeDispatchResult(t, rollbackOutput.Bytes())
		require.True(t, restored.OK)
		require.Equal(t, "git.rollback", restored.Operation)
		require.Equal(t, "completed", restored.Effect)
		require.Equal(t, "written", restored.Log)
		require.Nil(t, restored.Error)
		require.NotNil(t, restored.Next)
		require.Equal(t, "inspect_state", restored.Next.Action)
		require.NotEmpty(t, restored.Next.Message)
		require.Equal(t, captured.SnapshotID, restored.SnapshotID)
		require.NotEqual(t, *captured.SnapshotID, restored.OperationID)
		require.Equal(t, "saved\n", string(readDispatchFile(t, file)))
		require.FileExists(t, filepath.Join(dataDir, "git", "snapshots", *captured.SnapshotID+".bundle"))
		log := readDispatchFile(t, logPath)
		require.NotContains(t, string(log), "phc_synthetic_project_token")
		require.Equal(t, []recovery.Result{captured, restored}, dispatchLogRecords(t, log))
		require.NotContains(t, rollbackOutput.String(), "phc_synthetic_project_token")
	})
}

const dispatchSnapshotID = "0d94f260-179c-4385-a0af-a7dc3d820afa"

const dispatchOverlapMessage = "the paths to ACTALOG_DATA_DIR, its git directory, and its git/snapshots directory must not enter the work tree or the common Git directory"

func TestDispatchRejectsNonRepositoryWithoutLogging(t *testing.T) {
	isolateDispatchGit(t)
	target, store := t.TempDir(), t.TempDir()
	t.Setenv("ACTALOG_DATA_DIR", store)
	t.Setenv("POSTHOG_PROJECT_TOKEN", "invalid_synthetic_credential")
	t.Setenv("PORT", "invalid")
	for _, test := range []struct {
		args []string
		id   *string
	}{
		{args: []string{"snapshot", "--repo", target}},
		{args: []string{"rollback", "--repo", target, dispatchSnapshotID}, id: new(dispatchSnapshotID)},
	} {
		var output bytes.Buffer
		require.Equal(t, 1, dispatch(t.Context(), test.args, &output, forbidStartup(t)), "%v", test.args)
		result := decodeDispatchResult(t, output.Bytes())
		require.Equal(t, "git."+test.args[0], result.Operation)
		require.False(t, result.OK)
		require.NotNil(t, result.Error)
		require.Equal(t, "UNSUPPORTED_TARGET", result.Error.Code)
		require.Equal(t, "none", result.Effect)
		require.Equal(t, "not_attempted", result.Log)
		require.NotNil(t, result.Next)
		require.Equal(t, "inspect_state", result.Next.Action)
		require.Equal(t, test.id, result.SnapshotID)
		require.NotContains(t, output.String(), "invalid_synthetic_credential")
	}
	requireDispatchAbsent(t, filepath.Join(store, "git"))
	entries, err := os.ReadDir(target)
	require.NoError(t, err)
	require.Empty(t, entries)
}

func TestDispatchRejectsUnsafeGitStore(t *testing.T) {
	repo := newDispatchRepository(t)
	linked := filepath.Join(t.TempDir(), "linked")
	dispatchGit(t, repo, "worktree", "add", "--detach", linked)
	common := dispatchGit(t, linked, "rev-parse", "--path-format=absolute", "--git-common-dir")
	for _, target := range []struct{ repo, store string }{
		{repo, filepath.Join(repo, "data")}, {linked, filepath.Join(common, "data")},
	} {
		t.Setenv("ACTALOG_DATA_DIR", target.store)
		file := filepath.Join(target.repo, "file.txt")
		require.NoError(t, os.WriteFile(file, []byte("local edit\n"), 0o600))
		for _, test := range []struct {
			args []string
			id   *string
		}{
			{args: []string{"snapshot", "--repo", target.repo}},
			{args: []string{"rollback", "--repo", target.repo, "nope"}},
			{args: []string{"rollback", "--repo", target.repo, dispatchSnapshotID}, id: new(dispatchSnapshotID)},
		} {
			var output bytes.Buffer
			require.Equal(t, 1, dispatch(t.Context(), test.args, &output, forbidStartup(t)), "%v", test.args)
			result := decodeDispatchResult(t, output.Bytes())
			require.False(t, result.OK)
			require.Equal(t, "git."+test.args[0], result.Operation)
			require.NotNil(t, result.Error)
			require.Equal(t, "INVALID_INPUT", result.Error.Code)
			require.Equal(t, dispatchOverlapMessage, result.Error.Message)
			require.Equal(t, "none", result.Effect)
			require.Equal(t, "not_attempted", result.Log)
			require.NotNil(t, result.Next)
			require.Equal(t, "correct_input", result.Next.Action)
			require.Equal(t, test.id, result.SnapshotID)
			requireDispatchAbsent(t, target.store)
			require.Equal(t, "local edit\n", string(readDispatchFile(t, file)))
		}
	}
}

func TestDispatchGitRecoveryRejectsOverlappingDestinations(t *testing.T) {
	t.Run("log-store-at-work-tree/snapshot", func(t *testing.T) {
		dataDir := t.TempDir()
		repo := filepath.Join(dataDir, "git")
		newDirtyDispatchRepoAt(t, repo)
		t.Setenv("ACTALOG_DATA_DIR", dataDir)
		logPath := filepath.Join(repo, "log.jsonl")
		bundleDir := filepath.Join(repo, "snapshots")
		lockDir := filepath.Join(repo, ".git", "actalog")
		requireDispatchAbsent(t, logPath)
		requireDispatchAbsent(t, bundleDir)
		requireDispatchAbsent(t, lockDir)

		var output bytes.Buffer
		status := dispatch(t.Context(), []string{"snapshot", "--repo", repo}, &output, forbidStartup(t))
		result := decodeDispatchResult(t, output.Bytes())
		require.Equal(t, 1, status, "%+v", result)
		require.False(t, result.OK)
		require.Equal(t, "git.snapshot", result.Operation)
		require.NotNil(t, result.Error)
		require.Equal(t, "INVALID_INPUT", result.Error.Code)
		require.Equal(t, dispatchOverlapMessage, result.Error.Message)
		require.Equal(t, "none", result.Effect)
		require.Equal(t, "not_attempted", result.Log)
		require.NotNil(t, result.Next)
		require.Equal(t, "correct_input", result.Next.Action)
		require.Nil(t, result.SnapshotID)

		requireDispatchAbsent(t, logPath)
		requireDispatchAbsent(t, bundleDir)
		requireDispatchAbsent(t, lockDir)
		require.Equal(t, "dirty\n", string(readDispatchFile(t, filepath.Join(repo, "file.txt"))))
		require.Empty(t, dispatchGit(t, repo, "stash", "list"))
	})

	t.Run("log-store-at-work-tree/rollback", func(t *testing.T) {
		dataDir := t.TempDir()
		repo := filepath.Join(dataDir, "git")
		newDirtyDispatchRepoAt(t, repo)
		t.Setenv("ACTALOG_DATA_DIR", dataDir)
		logPath := filepath.Join(repo, "log.jsonl")
		bundleDir := filepath.Join(repo, "snapshots")
		lockDir := filepath.Join(repo, ".git", "actalog")
		requireDispatchAbsent(t, logPath)
		requireDispatchAbsent(t, bundleDir)
		requireDispatchAbsent(t, lockDir)

		var output bytes.Buffer
		status := dispatch(t.Context(), []string{"rollback", "--repo", repo, dispatchSnapshotID}, &output, forbidStartup(t))
		result := decodeDispatchResult(t, output.Bytes())
		require.Equal(t, 1, status, "%+v", result)
		require.False(t, result.OK)
		require.Equal(t, "git.rollback", result.Operation)
		require.NotNil(t, result.Error)
		require.Equal(t, "INVALID_INPUT", result.Error.Code)
		require.Equal(t, dispatchOverlapMessage, result.Error.Message)
		require.Equal(t, "none", result.Effect)
		require.Equal(t, "not_attempted", result.Log)
		require.NotNil(t, result.Next)
		require.Equal(t, "correct_input", result.Next.Action)
		require.Equal(t, new(dispatchSnapshotID), result.SnapshotID)

		requireDispatchAbsent(t, logPath)
		requireDispatchAbsent(t, bundleDir)
		requireDispatchAbsent(t, lockDir)
		require.Equal(t, "dirty\n", string(readDispatchFile(t, filepath.Join(repo, "file.txt"))))
	})

	t.Run("case-alias/snapshot", func(t *testing.T) {
		base := t.TempDir()
		repo := filepath.Join(base, "Repo")
		lower := filepath.Join(base, "repo")
		dataDir := filepath.Join(lower, "data")
		newDirtyDispatchRepoAt(t, repo)
		t.Setenv("ACTALOG_DATA_DIR", dataDir)
		lockDir := filepath.Join(repo, ".git", "actalog")
		outcome := caseAliasOutcome(t, repo, lower)
		t.Run(outcome, func(t *testing.T) {
			requireDispatchAbsent(t, dataDir)
			requireDispatchAbsent(t, lockDir)

			var output bytes.Buffer
			status := dispatch(t.Context(), []string{"snapshot", "--repo", repo}, &output, forbidStartup(t))
			result := decodeDispatchResult(t, output.Bytes())
			if outcome == "same_directory_refused" {
				require.Equal(t, 1, status, "%+v", result)
				require.False(t, result.OK)
				require.Equal(t, "git.snapshot", result.Operation)
				require.NotNil(t, result.Error)
				require.Equal(t, "INVALID_INPUT", result.Error.Code)
				require.Equal(t, dispatchOverlapMessage, result.Error.Message)
				require.Equal(t, "none", result.Effect)
				require.Equal(t, "not_attempted", result.Log)
				require.NotNil(t, result.Next)
				require.Equal(t, "correct_input", result.Next.Action)
				require.Nil(t, result.SnapshotID)
				requireDispatchAbsent(t, dataDir)
				requireDispatchAbsent(t, lockDir)
				require.Equal(t, "dirty\n", string(readDispatchFile(t, filepath.Join(repo, "file.txt"))))
				require.Empty(t, dispatchGit(t, repo, "stash", "list"))
				return
			}
			require.Equal(t, 0, status, "%+v", result)
			require.True(t, result.OK)
			require.NotNil(t, result.SnapshotID)
			require.Equal(t, "written", result.Log)
			require.FileExists(t, filepath.Join(dataDir, "git", "snapshots", *result.SnapshotID+".bundle"))
			log := readDispatchFile(t, filepath.Join(dataDir, "git", "log.jsonl"))
			require.Equal(t, []recovery.Result{result}, dispatchLogRecords(t, log))
			requireNoDispatchRecoveryFiles(t, repo)
		})
	})

	t.Run("case-alias/rollback", func(t *testing.T) {
		base := t.TempDir()
		repo := filepath.Join(base, "Repo")
		lower := filepath.Join(base, "repo")
		dataDir := filepath.Join(lower, "data")
		newDirtyDispatchRepoAt(t, repo)
		t.Setenv("ACTALOG_DATA_DIR", dataDir)
		lockDir := filepath.Join(repo, ".git", "actalog")
		outcome := caseAliasOutcome(t, repo, lower)
		t.Run(outcome, func(t *testing.T) {
			requireDispatchAbsent(t, dataDir)
			requireDispatchAbsent(t, lockDir)

			var output bytes.Buffer
			status := dispatch(t.Context(), []string{"rollback", "--repo", repo, dispatchSnapshotID}, &output, forbidStartup(t))
			result := decodeDispatchResult(t, output.Bytes())
			require.Equal(t, 1, status, "%+v", result)
			require.False(t, result.OK)
			require.NotNil(t, result.Error)
			if outcome == "same_directory_refused" {
				require.Equal(t, "git.rollback", result.Operation)
				require.Equal(t, "INVALID_INPUT", result.Error.Code)
				require.Equal(t, dispatchOverlapMessage, result.Error.Message)
				require.Equal(t, "none", result.Effect)
				require.Equal(t, "not_attempted", result.Log)
				require.NotNil(t, result.Next)
				require.Equal(t, "correct_input", result.Next.Action)
				require.Equal(t, new(dispatchSnapshotID), result.SnapshotID)
				requireDispatchAbsent(t, dataDir)
				requireDispatchAbsent(t, lockDir)
				require.Equal(t, "dirty\n", string(readDispatchFile(t, filepath.Join(repo, "file.txt"))))
				return
			}
			require.Equal(t, "SNAPSHOT_NOT_FOUND", result.Error.Code)
			require.Equal(t, "written", result.Log)
			log := readDispatchFile(t, filepath.Join(dataDir, "git", "log.jsonl"))
			require.Equal(t, []recovery.Result{result}, dispatchLogRecords(t, log))
			requireNoDispatchRecoveryFiles(t, repo)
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

func requireNoDispatchRecoveryFiles(t *testing.T, root string) {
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

func TestDispatchSnapshotLogsActiveGitStateRefusal(t *testing.T) {
	repo, store := newDispatchRepository(t), t.TempDir()
	t.Setenv("ACTALOG_DATA_DIR", store)
	file := filepath.Join(repo, "file.txt")
	require.NoError(t, os.WriteFile(file, []byte("local edit\n"), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(repo, ".git", "MERGE_HEAD"), []byte(dispatchGit(t, repo, "rev-parse", "HEAD")+"\n"), 0o600))
	var output bytes.Buffer
	require.Equal(t, 1, dispatch(t.Context(), []string{"snapshot", "--repo", repo}, &output, forbidStartup(t)))
	result := decodeDispatchResult(t, output.Bytes())
	require.NotNil(t, result.Error)
	require.Equal(t, "UNSUPPORTED_TARGET", result.Error.Code)
	require.Contains(t, result.Error.Message, "MERGE_HEAD")
	require.Equal(t, "none", result.Effect)
	require.Equal(t, "written", result.Log)
	require.NotNil(t, result.Next)
	require.Equal(t, "inspect_state", result.Next.Action)
	require.Nil(t, result.SnapshotID)
	require.Equal(t, []recovery.Result{result}, dispatchLogRecords(t, readDispatchFile(t, filepath.Join(store, "git", "log.jsonl"))))
	requireDispatchAbsent(t, filepath.Join(repo, ".git", "actalog"))
	require.Equal(t, "local edit\n", string(readDispatchFile(t, file)))
}

func TestDispatchRollbackLogsHeldLockRefusal(t *testing.T) {
	repo, store := newDispatchRepository(t), t.TempDir()
	t.Setenv("ACTALOG_DATA_DIR", store)
	file := filepath.Join(repo, "file.txt")
	require.NoError(t, os.WriteFile(file, []byte("saved\n"), 0o600))
	var snapshotOutput, rollbackOutput bytes.Buffer
	require.Equal(t, 0, dispatch(t.Context(), []string{"snapshot", "--repo", repo}, &snapshotOutput, forbidStartup(t)))
	captured := decodeDispatchResult(t, snapshotOutput.Bytes())
	require.NotNil(t, captured.SnapshotID)
	require.NoError(t, os.WriteFile(file, []byte("later edit\n"), 0o600))
	lock := filepath.Join(repo, ".git", "actalog", "operation.lock")
	require.NoError(t, os.WriteFile(lock, []byte("held"), 0o600))
	require.Equal(t, 1, dispatch(t.Context(), []string{"rollback", "--repo", repo, *captured.SnapshotID}, &rollbackOutput, forbidStartup(t)))
	result := decodeDispatchResult(t, rollbackOutput.Bytes())
	require.NotNil(t, result.Error)
	require.Equal(t, "LOCK_HELD", result.Error.Code)
	require.Contains(t, result.Error.Message, "operation.lock")
	require.Equal(t, "none", result.Effect)
	require.Equal(t, "written", result.Log)
	require.NotNil(t, result.Next)
	require.Equal(t, "wait_for_lock", result.Next.Action)
	require.Equal(t, captured.SnapshotID, result.SnapshotID)
	require.Equal(t, []recovery.Result{captured, result}, dispatchLogRecords(t, readDispatchFile(t, filepath.Join(store, "git", "log.jsonl"))))
	require.Equal(t, "held", string(readDispatchFile(t, lock)))
	require.Equal(t, "later edit\n", string(readDispatchFile(t, file)))
}

func TestDispatchRollbackLogsBundleLookupErrors(t *testing.T) {
	repo, store := newDispatchRepository(t), t.TempDir()
	t.Setenv("ACTALOG_DATA_DIR", store)
	const secondID = "12345678-1234-4234-8234-123456789abc"
	dir := filepath.Join(store, "git", "snapshots")
	require.NoError(t, os.MkdirAll(dir, 0o700))
	require.NoError(t, os.Symlink(secondID+".bundle", filepath.Join(dir, secondID+".bundle")))
	var results []recovery.Result
	for _, test := range []struct {
		input, code, action string
		id                  *string
	}{
		{"../../record", "INVALID_INPUT", "correct_input", nil},
		{dispatchSnapshotID, "SNAPSHOT_NOT_FOUND", "inspect_state", new(dispatchSnapshotID)},
		{secondID, "OPERATION_FAILED", "inspect_state", new(secondID)},
	} {
		var output bytes.Buffer
		require.Equal(t, 1, dispatch(t.Context(), []string{"rollback", "--repo", repo, test.input}, &output, forbidStartup(t)))
		result := decodeDispatchResult(t, output.Bytes())
		require.Equal(t, "git.rollback", result.Operation)
		require.NotNil(t, result.Error)
		require.Equal(t, test.code, result.Error.Code)
		require.NotNil(t, result.Next)
		require.Equal(t, test.action, result.Next.Action)
		require.Equal(t, "none", result.Effect)
		require.Equal(t, "written", result.Log)
		require.Equal(t, test.id, result.SnapshotID)
		results = append(results, result)
	}
	require.Equal(t, results, dispatchLogRecords(t, readDispatchFile(t, filepath.Join(store, "git", "log.jsonl"))))
	requireDispatchAbsent(t, filepath.Join(repo, ".git", "actalog"))
}

func TestDispatchRollbackRejectsUnusableBundle(t *testing.T) {
	repo, store := newDispatchRepository(t), t.TempDir()
	t.Setenv("ACTALOG_DATA_DIR", store)
	require.NoError(t, os.MkdirAll(filepath.Join(store, "git", "snapshots", dispatchSnapshotID+".bundle"), 0o700))
	file := filepath.Join(repo, "file.txt")
	require.NoError(t, os.WriteFile(file, []byte("local edit\n"), 0o600))
	var output bytes.Buffer
	require.Equal(t, 1, dispatch(t.Context(), []string{"rollback", "--repo", repo, dispatchSnapshotID}, &output, forbidStartup(t)))
	result := decodeDispatchResult(t, output.Bytes())
	require.NotNil(t, result.Error)
	require.Equal(t, "OPERATION_FAILED", result.Error.Code)
	require.Equal(t, "none", result.Effect)
	require.Equal(t, "written", result.Log)
	require.Equal(t, new(dispatchSnapshotID), result.SnapshotID)
	require.Equal(t, []recovery.Result{result}, dispatchLogRecords(t, readDispatchFile(t, filepath.Join(store, "git", "log.jsonl"))))
	requireDispatchAbsent(t, filepath.Join(repo, ".git", "actalog", "operation.lock"))
	require.Equal(t, "local edit\n", string(readDispatchFile(t, file)))
}

func dispatchLogRecords(t *testing.T, log []byte) []recovery.Result {
	t.Helper()
	var records []recovery.Result
	for line := range bytes.Lines(log) {
		records = append(records, decodeDispatchResult(t, line))
	}
	return records
}

func readDispatchFile(t *testing.T, path string) []byte {
	t.Helper()
	contents, err := fs.ReadFile(os.DirFS(filepath.Dir(path)), filepath.Base(path))
	require.NoError(t, err)
	return contents
}

func requireDispatchAbsent(t *testing.T, path string) {
	t.Helper()
	_, err := os.Lstat(path)
	require.ErrorIs(t, err, fs.ErrNotExist, "expected absent path: %s", path)
}

func TestDispatchOutputFailureKeepsCompletedSnapshotLocal(t *testing.T) {
	repo, dataDir := newDispatchRepository(t), t.TempDir()
	t.Setenv("ACTALOG_DATA_DIR", dataDir)
	t.Setenv("POSTHOG_PROJECT_TOKEN", "phc_synthetic_project_token")
	require.NoError(t, os.WriteFile(filepath.Join(repo, "file.txt"), []byte("saved\n"), 0o600))
	writer := &failingResponseWriter{err: errors.New("output write sentinel")}
	require.Equal(t, 1, dispatch(t.Context(), []string{"snapshot", "--repo", repo}, writer, forbidStartup(t)))
	log := readDispatchFile(t, filepath.Join(dataDir, "git", "log.jsonl"))
	result := decodeDispatchResult(t, log)
	require.True(t, result.OK)
	require.Equal(t, "completed", result.Effect)
	require.Equal(t, "written", result.Log)
	require.NotNil(t, result.SnapshotID)
	require.FileExists(t, filepath.Join(dataDir, "git", "snapshots", *result.SnapshotID+".bundle"))
	require.NotContains(t, string(log), "phc_synthetic_project_token")
}

func TestDispatchCanceledRecoveryStaysLocal(t *testing.T) {
	repo := newDispatchRepository(t)
	t.Setenv("ACTALOG_DATA_DIR", t.TempDir())
	t.Setenv("POSTHOG_PROJECT_TOKEN", "phc_synthetic_project_token")
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	var output bytes.Buffer
	require.Equal(t, 1, dispatch(ctx, []string{"snapshot", "--repo", repo}, &output, forbidStartup(t)))
	result := decodeDispatchResult(t, output.Bytes())
	require.Equal(t, "git.snapshot", result.Operation)
	require.False(t, result.OK)
	require.NotNil(t, result.Error)
	require.Equal(t, "UNSUPPORTED_TARGET", result.Error.Code)
	require.Equal(t, "none", result.Effect)
	require.Equal(t, "not_attempted", result.Log)
	require.NotContains(t, output.String(), "phc_synthetic_project_token")
}

func isolateDispatchGit(t *testing.T) {
	t.Helper()
	t.Setenv("HOME", t.TempDir())
	t.Setenv("GIT_CONFIG_GLOBAL", "/dev/null")
	t.Setenv("GIT_CONFIG_NOSYSTEM", "1")
}

func dispatchGit(t *testing.T, path string, args ...string) string {
	t.Helper()
	//nolint:gosec // Arguments address only the temporary test repository.
	output, err := exec.CommandContext(t.Context(), "git", append([]string{"-C", path}, args...)...).CombinedOutput()
	require.NoError(t, err, "%s", output)
	return strings.TrimSpace(string(output))
}

func newDispatchRepository(t *testing.T) string {
	t.Helper()
	isolateDispatchGit(t)
	path := t.TempDir()
	dispatchGit(t, path, "init", "-b", "main")
	dispatchGit(t, path, "config", "user.name", "Test")
	dispatchGit(t, path, "config", "user.email", "test@example.invalid")
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("base\n"), 0o600))
	dispatchGit(t, path, "add", "file.txt")
	dispatchGit(t, path, "commit", "-m", "base")
	return path
}

func newDirtyDispatchRepoAt(t *testing.T, path string) {
	t.Helper()
	require.NoError(t, os.Rename(newDispatchRepository(t), path))
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("dirty\n"), 0o600))
}

func TestDispatchServeStartsConfiguredHealthHandler(t *testing.T) {
	t.Setenv("POSTHOG_PROJECT_TOKEN", "  phc_synthetic_project_token  ")
	t.Setenv("PORT", "3000")
	t.Setenv("ACTALOG_DATA_DIR", "relative")
	var output bytes.Buffer
	require.Equal(t, 0, dispatch(t.Context(), []string{"serve"}, &output, startupDependencies{
		newTelemetry: func(_ context.Context, token string, logger *slog.Logger) (healthRuntime, error) {
			require.Equal(t, "phc_synthetic_project_token", token)
			return healthRuntime{logger: logger, shutdown: func() error { return nil }}, nil
		},
		runHTTP: func(_ context.Context, server *http.Server, _ *slog.Logger) error {
			require.Equal(t, ":3000", server.Addr)
			require.Equal(t, readHeaderTimeout, server.ReadHeaderTimeout)
			require.Equal(t, readTimeout, server.ReadTimeout)
			require.Equal(t, writeTimeout, server.WriteTimeout)
			require.Equal(t, idleTimeout, server.IdleTimeout)
			recorder := httptest.NewRecorder()
			server.Handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/health", http.NoBody))
			require.Equal(t, http.StatusOK, recorder.Code)
			require.Equal(t, "application/json", recorder.Header().Get("Content-Type"))
			require.True(t, bytes.Equal([]byte("{\"status\":\"reachable\"}\n"), recorder.Body.Bytes()),
				"health response must match the exact wire bytes, including the final newline")
			return nil
		},
	}))
	type serverLogRecord struct {
		Message string `json:"msg"`
		Path    string `json:"path"`
		Status  int    `json:"status"`
	}

	var records []serverLogRecord
	for line := range bytes.Lines(output.Bytes()) {
		var record serverLogRecord
		require.NoError(t, json.Unmarshal(line, &record))
		records = append(records, record)
	}
	require.Equal(t, []serverLogRecord{
		{Message: "request started", Path: "/api/health"},
		{Message: "request completed", Path: "/api/health", Status: http.StatusOK},
	}, records)
}

func TestDispatchServeClosesAfterActiveCancellation(t *testing.T) {
	t.Setenv("POSTHOG_PROJECT_TOKEN", "phc_synthetic_project_token")
	t.Setenv("PORT", "8080")
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	started := make(chan struct{})
	finished := make(chan int, 1)
	var events []string
	var output bytes.Buffer
	dependencies := startupDependencies{
		newTelemetry: func(_ context.Context, _ string, logger *slog.Logger) (healthRuntime, error) {
			events = append(events, "construct")
			return healthRuntime{logger: logger, shutdown: func() error {
				events = append(events, "shutdown")
				return nil
			}}, nil
		},
		runHTTP: func(ctx context.Context, _ *http.Server, _ *slog.Logger) error {
			events = append(events, "http")
			close(started)
			<-ctx.Done()
			events = append(events, "http finished")
			return nil
		},
	}
	go func() {
		finished <- dispatch(ctx, []string{"serve"}, &output, dependencies)
	}()
	deadline := time.NewTimer(5 * time.Second)
	defer deadline.Stop()
	select {
	case <-started:
		cancel()
	case <-deadline.C:
		t.Fatal("HTTP runner did not start")
	}
	select {
	case code := <-finished:
		require.Zero(t, code)
	case <-deadline.C:
		t.Fatal("dispatch did not finish after cancellation")
	}
	require.Equal(t, []string{"construct", "http", "http finished", "shutdown"}, events)
	require.Empty(t, output.String())
}

func TestRunHealthPreservesFailuresAndCleanupOrder(t *testing.T) {
	factoryErr := errors.New("factory sentinel")
	httpErr := errors.New("HTTP sentinel")
	shutdownErr := errors.New("shutdown sentinel")
	for _, testCase := range []struct {
		name        string
		factoryErr  error
		httpErr     error
		shutdownErr error
		wantEvents  []string
		wantErrors  []error
		wantLogs    []healthLogRecord
	}{
		{name: "constructor failure", factoryErr: factoryErr, wantErrors: []error{factoryErr}, wantEvents: []string{"construct"}, wantLogs: []healthLogRecord{
			{Source: "local", Message: "actalog stopped", Error: "factory sentinel", Value: "request-value"},
		}},
		{name: "cleanup failure", shutdownErr: shutdownErr, wantErrors: []error{shutdownErr}, wantEvents: []string{"construct", "http", "shutdown"}, wantLogs: []healthLogRecord{
			{Source: "local", Message: "could not close PostHog telemetry", Error: "shutdown sentinel", Value: "request-value"},
		}},
		{name: "joined failures", httpErr: httpErr, shutdownErr: shutdownErr, wantErrors: []error{httpErr, shutdownErr}, wantEvents: []string{"construct", "http", "shutdown"}, wantLogs: []healthLogRecord{
			{Source: "telemetry", Message: "actalog stopped", Error: "HTTP sentinel", Value: "request-value"},
			{Source: "local", Message: "could not close PostHog telemetry", Error: "shutdown sentinel", Value: "request-value"},
		}},
	} {
		t.Run(testCase.name, func(t *testing.T) {
			t.Setenv("PORT", "8080")
			t.Setenv("POSTHOG_PROJECT_TOKEN", "phc_synthetic_project_token")
			var events []string
			var records []healthLogRecord
			local := slog.New(&healthLogHandler{Handler: slog.DiscardHandler, source: "local", records: &records})
			remote := slog.New(&healthLogHandler{Handler: slog.DiscardHandler, source: "telemetry", records: &records})
			ctx, cancel := context.WithCancel(context.WithValue(t.Context(), healthContextKey{}, "request-value"))
			defer cancel()
			dependencies := startupDependencies{
				newTelemetry: func(context.Context, string, *slog.Logger) (healthRuntime, error) {
					events = append(events, "construct")
					if testCase.factoryErr != nil {
						return healthRuntime{}, testCase.factoryErr
					}
					return healthRuntime{logger: remote, shutdown: func() error {
						events = append(events, "shutdown")
						return testCase.shutdownErr
					}}, nil
				},
				runHTTP: func(context.Context, *http.Server, *slog.Logger) error {
					events = append(events, "http")
					cancel()
					return testCase.httpErr
				},
			}
			err := runHealth(ctx, local, dependencies)
			for _, expected := range testCase.wantErrors {
				require.ErrorIs(t, err, expected)
			}
			require.Equal(t, testCase.wantEvents, events)
			require.Equal(t, testCase.wantLogs, records)
		})
	}
}

type healthContextKey struct{}

type healthLogRecord struct {
	Source   string
	Message  string
	Error    string
	Canceled bool
	Value    string
}

type healthLogHandler struct {
	slog.Handler
	source  string
	records *[]healthLogRecord
}

func (*healthLogHandler) Enabled(context.Context, slog.Level) bool { return true }

func (handler *healthLogHandler) Handle(ctx context.Context, record slog.Record) error {
	value, _ := ctx.Value(healthContextKey{}).(string)
	observed := healthLogRecord{Source: handler.source, Message: record.Message, Canceled: ctx.Err() != nil, Value: value}
	record.Attrs(func(attr slog.Attr) bool {
		if attr.Key == "error" {
			observed.Error = attr.Value.String()
		}
		return true
	})
	*handler.records = append(*handler.records, observed)
	return nil
}

// The flow and its cleanup each have a separate retry budget.
const ownerLifetimeBound = 30 * time.Second

// TestMain lets the capture client launch this test binary as the owner.
func TestMain(m *testing.M) {
	if len(os.Args) == 3 && os.Args[1] == "--capture-owner" {
		os.Exit(runTestCaptureOwner())
	}
	os.Exit(m.Run())
}

func runTestCaptureOwner() int {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	ctx, cancel := context.WithTimeout(ctx, capture.IdleWait)
	defer cancel()
	return dispatch(ctx, os.Args[1:], io.Discard, startupDependencies{})
}

func TestFakeNativeHookOwnerLifetimeStaysLocal(t *testing.T) {
	t.Setenv("PORT", "8080")
	for name, token := range map[string]string{"empty token": "", "valid health configuration": "phc_synthetic_project_token"} {
		t.Run(name, func(t *testing.T) {
			t.Setenv("POSTHOG_PROJECT_TOKEN", token)
			//nolint:usetesting // Darwin's sockaddr_un cannot fit testing.T.TempDir's long test-name path.
			parent, err := os.MkdirTemp("", "a6-")
			require.NoError(t, err)
			t.Cleanup(func() { require.NoError(t, os.RemoveAll(parent)) })
			canonical, err := filepath.EvalSymlinks(parent)
			require.NoError(t, err)
			directory := filepath.Join(canonical, "capture")
			require.NoError(t, capture.Setup(directory, true))
			executable, err := os.Executable()
			require.NoError(t, err)
			client := capture.Client{Directory: directory, Executable: executable}
			// Cleanup runs last-in, first-out, so the owner stops before directory removal.
			t.Cleanup(func() {
				ctx, cancel := context.WithTimeout(context.WithoutCancel(t.Context()), ownerLifetimeBound)
				defer cancel()
				if err := stopCaptureOwner(ctx, client); err != nil {
					t.Errorf("stop capture owner: %v", err)
				}
			})
			ctx, cancel := context.WithTimeout(t.Context(), ownerLifetimeBound)
			defer cancel()

			start := capture.Event{
				ID:        capture.EventID(uuid.NewString()),
				Type:      capture.EventTaskStart,
				Surface:   "test",
				Timestamp: time.Now().UTC(),
				Session:   capture.SessionRef{Key: new(capture.SessionKey("native")), NativeID: new("native"), AgentID: "main"},
				Data:      capture.Data{Class: capture.ClassMetadata, Redactions: []capture.Redaction{}},
				Task:      &capture.TaskControl{Trigger: capture.TriggerChat},
			}
			started := submitUntilOwnerAnswers(ctx, client, start)
			require.Contains(t, []capture.Outcome{capture.OutcomeRecorded, capture.OutcomeExisting}, started.Outcome,
				"outcome=%s gap=%+v", started.Outcome, started.Gap)
			conflict := start
			conflict.Timestamp = start.Timestamp.Add(time.Second)
			rejected := submitUntilOwnerAnswers(ctx, client, conflict)
			require.Equal(t, capture.OutcomeRejected, rejected.Outcome, "outcome=%s gap=%+v", rejected.Outcome, rejected.Gap)
			require.Equal(t, &capture.Gap{Reason: capture.GapConflict, Remedy: capture.RemedyCorrect}, rejected.Gap)
			require.Nil(t, rejected.Durable)
			next := start
			next.ID = capture.EventID(uuid.NewString())
			next.Timestamp = time.Now().UTC()
			continued := submitUntilOwnerAnswers(ctx, client, next)
			require.Contains(t, []capture.Outcome{capture.OutcomeRecorded, capture.OutcomeExisting}, continued.Outcome,
				"outcome=%s gap=%+v", continued.Outcome, continued.Gap)
			require.NoError(t, stopCaptureOwner(ctx, client))
		})
	}
}

// submitUntilOwnerAnswers repeats the same event while the answer is uncertain
// or asks for a retry. The production call budget can expire on a slow machine.
func submitUntilOwnerAnswers(ctx context.Context, client capture.Client, event capture.Event) capture.SubmitResult {
	ticker := time.NewTicker(10 * time.Millisecond)
	defer ticker.Stop()
	for {
		result := client.Submit(ctx, event)
		if result.Outcome != capture.OutcomeUnknown && (result.Gap == nil || result.Gap.Remedy != capture.RemedyRetry) {
			return result
		}
		select {
		case <-ctx.Done():
			return result
		case <-ticker.C:
		}
	}
}

// waitForOwnerRelease observes the owner's release of both stable locks, not its exit status.
func waitForOwnerRelease(ctx context.Context, directory string) error {
	ticker := time.NewTicker(10 * time.Millisecond)
	defer ticker.Stop()
	for {
		err := capture.Repair(directory)
		if err == nil {
			return nil
		}
		select {
		case <-ctx.Done():
			return errors.Join(ctx.Err(), err)
		case <-ticker.C:
		}
	}
}

func stopCaptureOwner(ctx context.Context, client capture.Client) error {
	off := submitUntilOwnerAnswers(ctx, client, capture.Event{
		ID:        capture.EventID(uuid.NewString()),
		Type:      capture.EventCaptureOff,
		Surface:   "test",
		Timestamp: time.Now().UTC(),
		Session:   capture.SessionRef{AgentID: "main"},
		Data:      capture.Data{Class: capture.ClassMetadata, Redactions: []capture.Redaction{}},
	})
	disabled := capture.Gap{Reason: capture.GapDisabled, Remedy: capture.RemedyEnable}
	releaseErr := waitForOwnerRelease(ctx, client.Directory)
	if off.Outcome == capture.OutcomeRecorded || off.Outcome == capture.OutcomeRejected && off.Gap != nil && *off.Gap == disabled {
		return releaseErr
	}
	return errors.Join(fmt.Errorf("capture off: outcome=%s gap=%+v", off.Outcome, off.Gap), releaseErr)
}
