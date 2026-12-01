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
	"strconv"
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

func TestNewServerAppliesSettingsAndLogsRequests(t *testing.T) {
	t.Parallel()

	var logs bytes.Buffer
	server := newServer(0, slog.New(slog.NewJSONHandler(&logs, nil)))

	require.Equal(t, ":0", server.Addr)
	require.Equal(t, readHeaderTimeout, server.ReadHeaderTimeout)
	require.Equal(t, readTimeout, server.ReadTimeout)
	require.Equal(t, writeTimeout, server.WriteTimeout)
	require.Equal(t, idleTimeout, server.IdleTimeout)

	request := httptest.NewRequest(http.MethodGet, "/api/health", http.NoBody)
	recorder := httptest.NewRecorder()
	server.Handler.ServeHTTP(recorder, request)

	require.Equal(t, http.StatusOK, recorder.Code)
	require.Equal(t, "application/json", recorder.Header().Get("Content-Type"))
	require.True(t, bytes.Equal([]byte("{\"status\":\"reachable\"}\n"), recorder.Body.Bytes()),
		"health response must match the exact wire bytes, including the final newline")

	type serverLogRecord struct {
		Message string `json:"msg"`
		Path    string `json:"path"`
		Status  int    `json:"status"`
	}

	var records []serverLogRecord
	for line := range bytes.Lines(logs.Bytes()) {
		var record serverLogRecord
		require.NoError(t, json.Unmarshal(line, &record))
		records = append(records, record)
	}
	require.Equal(t, []serverLogRecord{
		{Message: "request started", Path: "/api/health"},
		{Message: "request completed", Path: "/api/health", Status: http.StatusOK},
	}, records)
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
	for _, testCase := range []struct {
		args  []string
		token string
	}{
		{args: nil},
		{args: []string{"serve", "extra"}},
		{args: []string{"unknown"}, token: "invalid_synthetic_credential"},
	} {
		t.Run(fmt.Sprint(testCase.args), func(t *testing.T) {
			t.Setenv("PORT", "invalid")
			t.Setenv("POSTHOG_PROJECT_TOKEN", testCase.token)
			if testCase.token == "" {
				require.NoError(t, os.Unsetenv("POSTHOG_PROJECT_TOKEN"))
			}
			t.Setenv("ACTALOG_DATA_DIR", "relative")
			var output bytes.Buffer
			require.Equal(t, 1, dispatch(t.Context(), testCase.args, &output, forbidStartup(t)))
			assertUsageResult(t, output.Bytes())
		})
	}
}

func TestDispatchUsageWireContract(t *testing.T) {
	t.Setenv("PORT", "8080")
	t.Setenv("POSTHOG_PROJECT_TOKEN", "phc_synthetic_project_token")
	t.Setenv("ACTALOG_DATA_DIR", t.TempDir())
	for _, args := range [][]string{
		nil,
		{"serve", "extra"},
		{"unknown"},
		{"snapshot", "--include-ignored", "secret"},
		{"snapshot", "extra"},
		{"rollback"},
		{"rollback", "--unknown"},
		{"pg"},
		{"pg", "unknown"},
		{"pg", "snapshot", "--store", "other"},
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
	for _, args := range [][]string{{"snapshot"}, {"rollback", "id"}, {"pg", "snapshot"}, {"pg", "rollback", "id"}, {"pg"}, {"snapshot", "extra"}} {
		t.Run(fmt.Sprint(args), func(t *testing.T) {
			var output bytes.Buffer
			require.Equal(t, 1, dispatch(t.Context(), args, &output, forbidStartup(t)))
			var result recovery.Result
			require.NoError(t, json.Unmarshal(output.Bytes(), &result))
			require.Equal(t, "usage", result.Operation)
			require.False(t, result.OK)
			require.NotNil(t, result.Error)
			require.Equal(t, "INVALID_INPUT", result.Error.Code)
			require.Contains(t, result.Error.Message, "DataDir")
			require.NotContains(t, output.String(), "phc_synthetic_project_token")
			require.Equal(t, "none", result.Effect)
		})
	}
}

func TestDispatchReportsLocalConfigurationFailureWithoutToken(t *testing.T) {
	t.Setenv("PORT", "8080")
	t.Setenv("POSTHOG_PROJECT_TOKEN", "")
	require.NoError(t, os.Unsetenv("POSTHOG_PROJECT_TOKEN"))
	t.Setenv("ACTALOG_DATA_DIR", "relative")
	var output bytes.Buffer
	require.Equal(t, 1, dispatch(t.Context(), []string{"snapshot"}, &output, forbidStartup(t)))
	var result recovery.Result
	require.NoError(t, json.Unmarshal(output.Bytes(), &result))
	require.Equal(t, "usage", result.Operation)
	require.False(t, result.OK)
	require.NotNil(t, result.Error)
	require.Equal(t, "INVALID_INPUT", result.Error.Code)
	require.Contains(t, result.Error.Message, "DataDir")
	require.Equal(t, "none", result.Effect)
}

func TestDispatchLocalCommandIgnoresPostHogToken(t *testing.T) {
	t.Setenv("PORT", "8080")
	t.Setenv("POSTHOG_PROJECT_TOKEN", "")
	require.NoError(t, os.Unsetenv("POSTHOG_PROJECT_TOKEN"))
	for _, tc := range dispatchOpenTokenCases {
		t.Run("git."+tc.command, func(t *testing.T) {
			fixture := tc.setup(t)
			t.Setenv("ACTALOG_DATA_DIR", fixture.store)
			before := fixture.baseline(t)
			var output bytes.Buffer
			require.Equal(t, 1, dispatch(t.Context(), tc.args(fixture.target), &output, forbidStartup(t)))
			result := readDispatchResult(t, output.Bytes())
			tc.requireFailure(t, fixture, result)
			require.NotContains(t, result.Error.Message, "PostHogProjectToken")
			fixture.requireEffects(t, before, tc, result)
		})
	}
	t.Setenv("ACTALOG_DATA_DIR", t.TempDir())
	for _, testCase := range []struct {
		args       []string
		operation  string
		code       string
		message    string
		log        string
		snapshotID *string
	}{
		{args: []string{"pg", "snapshot"}, operation: "pg.snapshot", code: "INVALID_INPUT", message: "use a Postgres URL with a host, user, and database", log: "written"},
		{args: []string{"pg", "rollback", "12345678-1234-4234-8234-123456789abc"}, operation: "pg.rollback", code: "INVALID_INPUT", message: "use a Postgres URL with a host, user, and database", log: "written", snapshotID: new("12345678-1234-4234-8234-123456789abc")},
	} {
		t.Run(testCase.operation, func(t *testing.T) {
			var output bytes.Buffer
			require.Equal(t, 1, dispatch(t.Context(), testCase.args, &output, forbidStartup(t)))
			var result recovery.Result
			require.NoError(t, json.Unmarshal(output.Bytes(), &result))
			require.Equal(t, testCase.operation, result.Operation)
			require.False(t, result.OK)
			require.NotNil(t, result.Error)
			require.Equal(t, testCase.code, result.Error.Code)
			if testCase.message != "" {
				require.Equal(t, testCase.message, result.Error.Message)
			}
			require.NotContains(t, result.Error.Message, "PostHogProjectToken")
			require.Equal(t, "none", result.Effect)
			require.Equal(t, testCase.log, result.Log)
			require.Equal(t, testCase.snapshotID, result.SnapshotID)
		})
	}
}

func TestDispatchServeValidatesHealthConfiguration(t *testing.T) {
	for _, testCase := range []struct {
		field string
		port  string
		token string
	}{
		//nolint:gosec // This token is synthetic test input, not a credential.
		{field: "Port", port: "0", token: "phc_synthetic_project_token"},
		{field: "PostHogProjectToken", port: "8080"},
	} {
		t.Run(testCase.field, func(t *testing.T) {
			t.Setenv("PORT", testCase.port)
			t.Setenv("POSTHOG_PROJECT_TOKEN", testCase.token)
			if testCase.token == "" {
				require.NoError(t, os.Unsetenv("POSTHOG_PROJECT_TOKEN"))
			}
			t.Setenv("ACTALOG_DATA_DIR", t.TempDir())
			var output bytes.Buffer
			require.Equal(t, 1, dispatch(t.Context(), []string{"serve"}, &output, forbidStartup(t)))
			records := readStartupLogs(t, output.Bytes())
			require.Len(t, records, 1)
			require.Contains(t, records[0].Error, "invalid configuration")
			require.Contains(t, records[0].Error, testCase.field)
			require.Equal(t, []startupLogRecord{{Level: "ERROR", Message: "actalog stopped", Error: records[0].Error}}, records)
			require.NotContains(t, output.String(), "phc_synthetic_project_token")
		})
	}
}

const dispatchAttemptIDPattern = `^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`

var dispatchWireKeys = []string{"schema_version", "ok", "operation", "operation_id", "snapshot_id", "effect", "error", "conflicts", "log", "next"}

func readDispatchResult(t *testing.T, output []byte) recovery.Result {
	t.Helper()
	var wire map[string]json.RawMessage
	require.NoError(t, json.Unmarshal(output, &wire))
	require.ElementsMatch(t, dispatchWireKeys, slices.Collect(maps.Keys(wire)))
	require.JSONEq(t, `[]`, string(wire["conflicts"]))
	var result recovery.Result
	require.NoError(t, json.Unmarshal(output, &result))
	require.Equal(t, strconv.FormatBool(result.OK), string(wire["ok"]))
	require.Equal(t, 1, result.SchemaVersion)
	require.Regexp(t, dispatchAttemptIDPattern, result.OperationID)
	if result.SnapshotID == nil {
		require.Equal(t, "null", string(wire["snapshot_id"]))
	}
	return result
}

func assertUsageResult(t *testing.T, output []byte) {
	t.Helper()
	result := readDispatchResult(t, output)
	require.Equal(t, "usage", result.Operation)
	require.False(t, result.OK)
	require.NotNil(t, result.Error)
	require.Equal(t, "INVALID_INPUT", result.Error.Code)
	require.Contains(t, result.Error.Message, "serve")
	require.NotContains(t, string(output), "synthetic_credential")
	require.NotContains(t, string(output), "phc_synthetic_project_token")
	require.NotContains(t, string(output), "actalog stopped")
	require.NotContains(t, string(output), "actalog listening")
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
	for _, testCase := range []struct {
		token string
		port  string
	}{
		{port: "invalid"},
		//nolint:gosec // This token is synthetic test input, not a credential.
		{token: "phc_synthetic_project_token", port: "8080"},
	} {
		t.Run(testCase.token, func(t *testing.T) {
			repo := newDispatchRepository(t)
			dataDir := t.TempDir()
			t.Setenv("ACTALOG_DATA_DIR", dataDir)
			t.Setenv("POSTHOG_PROJECT_TOKEN", testCase.token)
			if testCase.token == "" {
				require.NoError(t, os.Unsetenv("POSTHOG_PROJECT_TOKEN"))
			}
			t.Setenv("PORT", testCase.port)
			file := filepath.Join(repo, "file.txt")
			require.NoError(t, os.WriteFile(file, []byte("saved\n"), 0o600))
			lock := filepath.Join(repo, ".git", "actalog", "operation.lock")
			logPath := filepath.Join(dataDir, "git", "log.jsonl")
			// Both children use this capture, even when only rollback is selected.
			var snapshotOutput bytes.Buffer
			status := dispatch(t.Context(), []string{"snapshot", "--repo", repo}, &snapshotOutput, forbidStartup(t))
			captured := readDispatchResult(t, snapshotOutput.Bytes())
			t.Run("snapshot", func(t *testing.T) {
				require.Equal(t, 0, status)
				requireDispatchAbsent(t, lock)
				require.True(t, captured.OK)
				require.Equal(t, "git.snapshot", captured.Operation)
				require.Equal(t, "completed", captured.Effect)
				require.Equal(t, "written", captured.Log)
				require.Nil(t, captured.Error)
				require.Nil(t, captured.Next)
				require.NotNil(t, captured.SnapshotID)
				require.Equal(t, captured.OperationID, *captured.SnapshotID)
				require.Regexp(t, dispatchAttemptIDPattern, *captured.SnapshotID)
				require.FileExists(t, filepath.Join(dataDir, "git", "snapshots", *captured.SnapshotID+".bundle"))
				require.Equal(t, "saved\n", string(readDispatchFile(t, file)))
				require.Equal(t, []recovery.Result{captured}, dispatchLogRecords(t, readDispatchFile(t, logPath)))
				require.NotContains(t, snapshotOutput.String(), "phc_synthetic_project_token")
			})
			t.Run("rollback", func(t *testing.T) {
				require.NotNil(t, captured.SnapshotID)
				t.Setenv("POSTHOG_PROJECT_TOKEN", "phc_synthetic_project_token")
				require.NoError(t, os.WriteFile(file, []byte("base\n"), 0o600))
				var rollbackOutput bytes.Buffer
				require.Equal(t, 0, dispatch(t.Context(), []string{"rollback", "--repo", repo, *captured.SnapshotID}, &rollbackOutput, forbidStartup(t)))
				requireDispatchAbsent(t, lock)
				restored := readDispatchResult(t, rollbackOutput.Bytes())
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
		})
	}
}

const dispatchSnapshotID = "0d94f260-179c-4385-a0af-a7dc3d820afa"

type dispatchFailure struct {
	code   string
	cause  string
	action string
}

var (
	dispatchOpenError   = dispatchFailure{"UNSUPPORTED_TARGET", "requires a non-bare repository with a work tree", "inspect_state"}
	dispatchStoreError  = dispatchFailure{"INVALID_INPUT", "ACTALOG_DATA_DIR must be outside the repository work tree and Git directory", "correct_input"}
	dispatchMarkerError = dispatchFailure{"UNSUPPORTED_TARGET", "repository has an active Git state: MERGE_HEAD", "inspect_state"}
	dispatchLockError   = dispatchFailure{"LOCK_HELD", "cannot acquire operation lock", "wait_for_lock"}
	dispatchIDError     = dispatchFailure{"INVALID_INPUT", "snapshot ID must be a canonical lowercase UUID v4", "correct_input"}
	dispatchLookupError = dispatchFailure{"OPERATION_FAILED", "cannot read snapshot " + dispatchSnapshotID, "inspect_state"}
	dispatchMissing     = dispatchFailure{"SNAPSHOT_NOT_FOUND", "cannot read snapshot " + dispatchSnapshotID, "inspect_state"}
	dispatchReaderError = dispatchFailure{"OPERATION_FAILED", "bundle list-heads", "inspect_state"}
)

type dispatchLogChange struct {
	state string
	added int
}

var (
	dispatchNoAppend = dispatchLogChange{"not_attempted", 0}
	dispatchAppend   = dispatchLogChange{"written", 1}
)

type dispatchFailureCase struct {
	name    string
	command string
	inputID string
	setup   func(*testing.T) dispatchFixture
	failure dispatchFailure
	wantID  string // Empty means JSON null.
	log     dispatchLogChange
}

var dispatchOpenTokenCases = []dispatchFailureCase{
	{command: "snapshot", setup: dispatchOutsideRepository, failure: dispatchOpenError, log: dispatchNoAppend},
	{command: "rollback", inputID: "id", setup: dispatchOutsideRepository, failure: dispatchOpenError, log: dispatchNoAppend},
}

var dispatchFailureCases = []dispatchFailureCase{
	{
		name: "rollback outside a repository with a canonical ID", command: "rollback", inputID: dispatchSnapshotID, setup: dispatchOutsideRepository,
		failure: dispatchOpenError, wantID: dispatchSnapshotID, log: dispatchNoAppend,
	},
	{
		name: "snapshot with a work tree store", command: "snapshot", setup: dispatchWorkTreeStore,
		failure: dispatchStoreError, log: dispatchNoAppend,
	},
	{
		name: "snapshot with a linked common directory store", command: "snapshot", setup: dispatchCommonStore,
		failure: dispatchStoreError, log: dispatchNoAppend,
	},
	{
		name: "rollback with an invalid ID and a work tree store", command: "rollback", inputID: "nope", setup: dispatchWorkTreeStore,
		failure: dispatchStoreError, log: dispatchNoAppend,
	},
	{
		name: "rollback with a missing bundle and a work tree store", command: "rollback", inputID: dispatchSnapshotID, setup: dispatchWorkTreeStore,
		failure: dispatchStoreError, wantID: dispatchSnapshotID, log: dispatchNoAppend,
	},
	{
		name: "rollback with a missing bundle and a linked common directory store", command: "rollback", inputID: dispatchSnapshotID, setup: dispatchCommonStore,
		failure: dispatchStoreError, wantID: dispatchSnapshotID, log: dispatchNoAppend,
	},
	{
		name: "snapshot with a marker", command: "snapshot", setup: dispatchMarkedRepo,
		failure: dispatchMarkerError, log: dispatchAppend,
	},
	{
		name: "rollback with a placeholder and a marker", command: "rollback", inputID: dispatchSnapshotID, setup: dispatchMarkedPlaceholder,
		failure: dispatchMarkerError, wantID: dispatchSnapshotID, log: dispatchAppend,
	},
	{
		name: "snapshot with a held lock", command: "snapshot", setup: dispatchHeldRepo,
		failure: dispatchLockError, log: dispatchAppend,
	},
	{
		name: "rollback with a placeholder and a held lock", command: "rollback", inputID: dispatchSnapshotID, setup: dispatchHeldPlaceholder,
		failure: dispatchLockError, wantID: dispatchSnapshotID, log: dispatchAppend,
	},
	{
		name: "rollback with a self-referential bundle link", command: "rollback", inputID: dispatchSnapshotID, setup: dispatchStatError,
		failure: dispatchLookupError, wantID: dispatchSnapshotID, log: dispatchAppend,
	},
	{
		name: "rollback with an invalid ID and a marker", command: "rollback", inputID: "nope", setup: dispatchMarkedRepo,
		failure: dispatchIDError, log: dispatchAppend,
	},
	{
		name: "rollback with an invalid ID and a held lock", command: "rollback", inputID: "nope", setup: dispatchHeldRepo,
		failure: dispatchIDError, log: dispatchAppend,
	},
	{
		name: "rollback with a missing bundle and a marker", command: "rollback", inputID: dispatchSnapshotID, setup: dispatchMarkedRepo,
		failure: dispatchMissing, wantID: dispatchSnapshotID, log: dispatchAppend,
	},
	{
		name: "rollback with a missing bundle and a held lock", command: "rollback", inputID: dispatchSnapshotID, setup: dispatchHeldRepo,
		failure: dispatchMissing, wantID: dispatchSnapshotID, log: dispatchAppend,
	},
	{
		name: "rollback with a directory at the bundle path", command: "rollback", inputID: dispatchSnapshotID, setup: dispatchBundleDirectory,
		failure: dispatchReaderError, wantID: dispatchSnapshotID, log: dispatchAppend,
	},
}

func TestDispatchGitRecoveryFailureLog(t *testing.T) {
	for _, tc := range dispatchFailureCases {
		t.Run(tc.name, func(t *testing.T) {
			fixture := tc.setup(t)
			t.Setenv("ACTALOG_DATA_DIR", fixture.store)
			before := fixture.baseline(t)
			var output bytes.Buffer
			require.Equal(t, 1, dispatch(t.Context(), tc.args(fixture.target), &output, forbidStartup(t)))
			result := readDispatchResult(t, output.Bytes())
			tc.requireFailure(t, fixture, result)
			fixture.requireEffects(t, before, tc, result)
		})
	}
}

func (tc dispatchFailureCase) args(repo string) []string {
	args := []string{tc.command, "--repo", repo}
	if tc.command == "rollback" {
		args = append(args, tc.inputID)
	}
	return args
}

func (tc dispatchFailureCase) requireFailure(t *testing.T, fixture dispatchFixture, result recovery.Result) {
	t.Helper()
	require.False(t, result.OK)
	require.Equal(t, "git."+tc.command, result.Operation)
	require.NotNil(t, result.Error)
	require.Equal(t, tc.failure.code, result.Error.Code)
	require.Contains(t, result.Error.Message, tc.failure.cause)
	switch tc.failure {
	case dispatchLockError:
		require.Contains(t, result.Error.Message, fixture.lockPath())
	case dispatchLookupError, dispatchMissing, dispatchReaderError:
		require.Contains(t, result.Error.Message, fixture.bundlePath())
	}
	require.Equal(t, "none", result.Effect)
	require.Equal(t, tc.log.state, result.Log)
	require.NotNil(t, result.Next)
	require.Equal(t, tc.failure.action, result.Next.Action)
	require.NotEmpty(t, result.Next.Message)
	if tc.wantID == "" {
		require.Nil(t, result.SnapshotID)
		return
	}
	require.Equal(t, &tc.wantID, result.SnapshotID)
	require.NotEqual(t, tc.wantID, result.OperationID)
}

type dispatchFixture struct {
	target    string
	common    string // Empty for a non-repository.
	store     string
	unsafe    bool
	keptFiles []string
}

func (f *dispatchFixture) lockPath() string {
	return filepath.Join(f.common, "actalog", "operation.lock")
}

func (f *dispatchFixture) bundlePath() string {
	return filepath.Join(f.store, "git", "snapshots", dispatchSnapshotID+".bundle")
}

func dispatchOutsideRepository(t *testing.T) dispatchFixture {
	t.Helper()
	isolateDispatchGit(t)
	return dispatchFixture{target: t.TempDir(), store: newDispatchStore(t)}
}

func dispatchWorkTreeStore(t *testing.T) dispatchFixture {
	t.Helper()
	repo := newDispatchRepository(t)
	return dispatchFixture{target: repo, common: filepath.Join(repo, ".git"), store: filepath.Join(repo, "data"), unsafe: true}
}

func dispatchCommonStore(t *testing.T) dispatchFixture {
	t.Helper()
	repo := newDispatchRepository(t)
	linked := filepath.Join(t.TempDir(), "linked")
	dispatchGit(t, repo, "worktree", "add", "--detach", linked)
	common := dispatchGit(t, linked, "rev-parse", "--path-format=absolute", "--git-common-dir")
	return dispatchFixture{target: linked, common: common, store: filepath.Join(common, "data"), unsafe: true}
}

func dispatchExternalStore(t *testing.T) dispatchFixture {
	t.Helper()
	repo := newDispatchRepository(t)
	common, err := filepath.EvalSymlinks(filepath.Join(repo, ".git"))
	require.NoError(t, err)
	return dispatchFixture{target: repo, common: common, store: newDispatchStore(t)}
}

func newDispatchStore(t *testing.T) string {
	t.Helper()
	store := t.TempDir()
	require.NoError(t, os.Mkdir(filepath.Join(store, "git"), 0o700))
	seed := recovery.Result{SchemaVersion: 1, OK: true, Operation: "git.snapshot", OperationID: "12345678-1234-4234-8234-123456789abc", Effect: "none", Conflicts: []string{}, Log: "written"}
	data, err := json.Marshal(seed)
	require.NoError(t, err)
	require.NoError(t, os.WriteFile(filepath.Join(store, "git", "log.jsonl"), append(data, '\n'), 0o600))
	return store
}

func (f *dispatchFixture) keepFile(t *testing.T, path string, contents string) {
	t.Helper()
	require.NoError(t, os.MkdirAll(filepath.Dir(path), 0o700))
	require.NoError(t, os.WriteFile(path, []byte(contents), 0o600))
	f.keptFiles = append(f.keptFiles, path)
}

func dispatchMarkedRepo(t *testing.T) dispatchFixture {
	t.Helper()
	f := dispatchExternalStore(t)
	f.keepFile(t, filepath.Join(f.common, "MERGE_HEAD"), dispatchGit(t, f.target, "rev-parse", "HEAD")+"\n")
	return f
}

func dispatchHeldRepo(t *testing.T) dispatchFixture {
	t.Helper()
	f := dispatchExternalStore(t)
	f.keepFile(t, f.lockPath(), "held")
	return f
}

func dispatchMarkedPlaceholder(t *testing.T) dispatchFixture {
	t.Helper()
	f := dispatchMarkedRepo(t)
	f.keepFile(t, f.bundlePath(), "not a Git bundle")
	return f
}

func dispatchHeldPlaceholder(t *testing.T) dispatchFixture {
	t.Helper()
	f := dispatchHeldRepo(t)
	f.keepFile(t, f.bundlePath(), "not a Git bundle")
	return f
}

func dispatchStatError(t *testing.T) dispatchFixture {
	t.Helper()
	f := dispatchExternalStore(t)
	path := f.bundlePath()
	require.NoError(t, os.MkdirAll(filepath.Dir(path), 0o700))
	require.NoError(t, os.Symlink(filepath.Base(path), path))
	return f
}

func dispatchBundleDirectory(t *testing.T) dispatchFixture {
	t.Helper()
	f := dispatchExternalStore(t)
	require.NoError(t, os.MkdirAll(f.bundlePath(), 0o700))
	return f
}

func dispatchInventory(t *testing.T, dir string) []string {
	t.Helper()
	var entries []string
	root := os.DirFS(dir)
	err := fs.WalkDir(root, ".", func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		item := entry.Type().String() + " " + path
		if entry.Type()&fs.ModeSymlink != 0 {
			target, readErr := fs.ReadLink(root, path)
			require.NoError(t, readErr)
			item += " -> " + target
		}
		entries = append(entries, item)
		return nil
	})
	require.NoError(t, err)
	return entries
}

func (f *dispatchFixture) workTreeFiles(t *testing.T) map[string][]byte {
	t.Helper()
	files := make(map[string][]byte)
	paths := dispatchGit(t, f.target, "ls-files", "--cached", "--others", "-z")
	for paths != "" {
		var path string
		path, paths, _ = strings.Cut(paths, "\x00")
		files[path] = readDispatchFile(t, filepath.Join(f.target, path))
	}
	return files
}

type dispatchBaseline struct {
	store    []string
	log      []byte
	target   []string
	refs     string
	stash    string
	files    map[string][]byte
	workTree map[string][]byte
	staged   string
	gitDir   string
}

func (f *dispatchFixture) baseline(t *testing.T) dispatchBaseline {
	t.Helper()
	var before dispatchBaseline
	if f.unsafe {
		requireDispatchAbsent(t, f.store)
	} else {
		before.store = dispatchInventory(t, f.store)
		before.log = readDispatchFile(t, filepath.Join(f.store, "git", "log.jsonl"))
	}
	if f.common == "" {
		before.target = dispatchInventory(t, f.target)
		return before
	}
	before.workTree = f.workTreeFiles(t)
	before.staged = dispatchGit(t, f.target, "ls-files", "--stage", "-z")
	before.gitDir = dispatchGit(t, f.target, "rev-parse", "--absolute-git-dir")
	before.refs = dispatchGit(t, f.target, "for-each-ref", "refs/actalog/snapshots")
	before.stash = dispatchGit(t, f.target, "stash", "list")
	before.files = make(map[string][]byte, len(f.keptFiles))
	for _, path := range f.keptFiles {
		before.files[path] = readDispatchFile(t, path)
	}
	return before
}

func (f *dispatchFixture) requireEffects(t *testing.T, before dispatchBaseline, tc dispatchFailureCase, result recovery.Result) {
	t.Helper()
	f.requireStore(t, before, tc.log, result)
	if f.common == "" {
		require.Equal(t, before.target, dispatchInventory(t, f.target))
		return
	}
	require.Equal(t, before.workTree, f.workTreeFiles(t), "work tree files changed")
	require.Equal(t, before.staged, dispatchGit(t, f.target, "ls-files", "--stage", "-z"), "staged entries changed")
	require.Equal(t, before.refs, dispatchGit(t, f.target, "for-each-ref", "refs/actalog/snapshots"))
	require.Equal(t, before.stash, dispatchGit(t, f.target, "stash", "list"))
	for path, contents := range before.files {
		require.Equal(t, contents, readDispatchFile(t, path), "fixture changed: %s", path)
	}
	switch {
	case tc.failure == dispatchReaderError:
		requireDispatchAbsent(t, f.lockPath())
	case !slices.Contains(f.keptFiles, f.lockPath()):
		requireDispatchAbsent(t, filepath.Dir(f.lockPath()))
		requireDispatchAbsent(t, filepath.Join(before.gitDir, "actalog"))
	}
}

func (f *dispatchFixture) requireStore(t *testing.T, before dispatchBaseline, logChange dispatchLogChange, result recovery.Result) {
	t.Helper()
	if f.unsafe {
		requireDispatchAbsent(t, f.store)
		return
	}
	require.Equal(t, before.store, dispatchInventory(t, f.store))
	log := readDispatchFile(t, filepath.Join(f.store, "git", "log.jsonl"))
	if logChange.added == 0 {
		require.Equal(t, before.log, log)
		return
	}
	prior := dispatchLogRecords(t, before.log)
	require.Equal(t, append(prior, result), dispatchLogRecords(t, log))
}

func dispatchLogRecords(t *testing.T, log []byte) []recovery.Result {
	t.Helper()
	var records []recovery.Result
	for line := range bytes.Lines(log) {
		var result recovery.Result
		require.NoError(t, json.Unmarshal(line, &result))
		records = append(records, result)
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

func TestDispatchRecoveryFailureIgnoresMalformedHealthToken(t *testing.T) {
	t.Setenv("ACTALOG_DATA_DIR", t.TempDir())
	t.Setenv("POSTHOG_PROJECT_TOKEN", "invalid_synthetic_credential")
	t.Setenv("PORT", "8080")
	var output bytes.Buffer
	require.Equal(t, 1, dispatch(t.Context(), []string{"snapshot", "--repo", t.TempDir()}, &output, forbidStartup(t)))
	var result recovery.Result
	require.NoError(t, json.Unmarshal(output.Bytes(), &result))
	require.Equal(t, "git.snapshot", result.Operation)
	require.False(t, result.OK)
	require.NotNil(t, result.Error)
	require.Equal(t, "UNSUPPORTED_TARGET", result.Error.Code)
	require.Equal(t, "none", result.Effect)
	require.NotContains(t, output.String(), "invalid_synthetic_credential")
}

func TestDispatchOutputFailureKeepsCompletedSnapshotLocal(t *testing.T) {
	repo := newDispatchRepository(t)
	dataDir := t.TempDir()
	t.Setenv("ACTALOG_DATA_DIR", dataDir)
	t.Setenv("POSTHOG_PROJECT_TOKEN", "phc_synthetic_project_token")
	require.NoError(t, os.WriteFile(filepath.Join(repo, "file.txt"), []byte("saved\n"), 0o600))
	writer := &failingResponseWriter{err: errors.New("output write sentinel")}
	require.Equal(t, 1, dispatch(t.Context(), []string{"snapshot", "--repo", repo}, writer, forbidStartup(t)))
	//nolint:gosec // Read only the result log in the temporary test store.
	log, err := os.ReadFile(filepath.Join(dataDir, "git", "log.jsonl"))
	require.NoError(t, err)
	var result recovery.Result
	require.NoError(t, json.Unmarshal(log, &result))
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
	var result recovery.Result
	require.NoError(t, json.Unmarshal(output.Bytes(), &result))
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

func TestDispatchServeStartsConfiguredHealthHandler(t *testing.T) {
	t.Setenv("POSTHOG_PROJECT_TOKEN", "  phc_synthetic_project_token  ")
	t.Setenv("PORT", "3000")
	t.Setenv("ACTALOG_DATA_DIR", "relative")
	var events []string
	var output bytes.Buffer
	dependencies := startupDependencies{
		newTelemetry: func(_ context.Context, token string, logger *slog.Logger) (healthRuntime, error) {
			require.Equal(t, "phc_synthetic_project_token", token)
			events = append(events, "construct")
			return healthRuntime{logger: logger, shutdown: func() error {
				events = append(events, "shutdown")
				return nil
			}}, nil
		},
		runHTTP: func(_ context.Context, server *http.Server, _ *slog.Logger) error {
			events = append(events, "http")
			require.Equal(t, ":3000", server.Addr)
			recorder := httptest.NewRecorder()
			server.Handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/health", http.NoBody))
			require.Equal(t, http.StatusOK, recorder.Code)
			require.Equal(t, "application/json", recorder.Header().Get("Content-Type"))
			require.True(t, bytes.Equal([]byte("{\"status\":\"reachable\"}\n"), recorder.Body.Bytes()),
				"health response must match the exact wire bytes, including the final newline")
			return nil
		},
	}
	require.Equal(t, 0, dispatch(t.Context(), []string{"serve"}, &output, dependencies))
	require.Equal(t, []string{"construct", "http", "shutdown"}, events)
	require.Equal(t, []startupLogRecord{
		{Level: "INFO", Message: "request started"},
		{Level: "INFO", Message: "request completed"},
	}, readStartupLogs(t, output.Bytes()))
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
		{name: "HTTP failure", httpErr: httpErr, wantErrors: []error{httpErr}, wantEvents: []string{"construct", "http", "shutdown"}, wantLogs: []healthLogRecord{
			{Source: "telemetry", Message: "actalog stopped", Error: "HTTP sentinel", Value: "request-value"},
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

// ownerLifetimeBound bounds each owner-lifetime flow and its cleanup. Each
// Submit keeps the production call budget, so a slow answer is retried inside
// this bound.
const ownerLifetimeBound = 30 * time.Second

// TestMain runs the private capture-owner branch when the capture client
// launches this test binary as the owner.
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
	for _, testCase := range []struct {
		name  string
		token string
	}{
		{name: "token absent"},
		//nolint:gosec // This token is synthetic test input, not a credential.
		{name: "valid health configuration", token: "phc_synthetic_project_token"},
	} {
		t.Run(testCase.name, func(t *testing.T) {
			t.Setenv("PORT", "8080")
			t.Setenv("POSTHOG_PROJECT_TOKEN", testCase.token)
			if testCase.token == "" {
				require.NoError(t, os.Unsetenv("POSTHOG_PROJECT_TOKEN"))
			}
			runFakeNativeHookLifetime(t)
		})
	}
}

func runFakeNativeHookLifetime(t *testing.T) {
	t.Helper()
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
	t.Cleanup(func() { stopFakeNativeHookOwner(t, client) })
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
		"the owner did not stay up; check for a telemetry or health-configuration call in the private capture-owner branch; last result: %s",
		describeSubmitResult(started))

	conflict := submitUntilOwnerAnswers(ctx, client, capture.Event{
		ID:        start.ID,
		Type:      capture.EventTaskStart,
		Surface:   "test",
		Timestamp: start.Timestamp.Add(time.Second),
		Session:   capture.SessionRef{Key: new(capture.SessionKey("native")), NativeID: new("native"), AgentID: "main"},
		Data:      capture.Data{Class: capture.ClassMetadata, Redactions: []capture.Redaction{}},
		Task:      &capture.TaskControl{Trigger: capture.TriggerChat},
	})
	require.Equal(t, capture.OutcomeRejected, conflict.Outcome, describeSubmitResult(conflict))
	require.Equal(t, &capture.Gap{Reason: capture.GapConflict, Remedy: capture.RemedyCorrect}, conflict.Gap)
	require.Nil(t, conflict.Durable)

	next := submitUntilOwnerAnswers(ctx, client, capture.Event{
		ID:        capture.EventID(uuid.NewString()),
		Type:      capture.EventTaskStart,
		Surface:   "test",
		Timestamp: time.Now().UTC(),
		Session:   capture.SessionRef{Key: new(capture.SessionKey("native")), NativeID: new("native"), AgentID: "main"},
		Data:      capture.Data{Class: capture.ClassMetadata, Redactions: []capture.Redaction{}},
		Task:      &capture.TaskControl{Trigger: capture.TriggerChat},
	})
	// A retry after a lost answer finds the event that the first attempt recorded.
	require.Contains(t, []capture.Outcome{capture.OutcomeRecorded, capture.OutcomeExisting}, next.Outcome, describeSubmitResult(next))

	off := submitUntilOwnerAnswers(ctx, client, capture.Event{
		ID:        capture.EventID(uuid.NewString()),
		Type:      capture.EventCaptureOff,
		Surface:   "test",
		Timestamp: time.Now().UTC(),
		Session:   capture.SessionRef{AgentID: "main"},
		Data:      capture.Data{Class: capture.ClassMetadata, Redactions: []capture.Redaction{}},
	})
	require.True(t, captureIsOff(off), describeSubmitResult(off))
	require.NoError(t, waitForOwnerRelease(ctx, directory))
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

func stopFakeNativeHookOwner(t *testing.T, client capture.Client) {
	t.Helper()
	// t.Context is canceled before cleanup runs. Keep its values with a new bound.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(t.Context()), ownerLifetimeBound)
	defer cancel()
	off := submitUntilOwnerAnswers(ctx, client, capture.Event{
		ID:        capture.EventID(uuid.NewString()),
		Type:      capture.EventCaptureOff,
		Surface:   "test",
		Timestamp: time.Now().UTC(),
		Session:   capture.SessionRef{AgentID: "main"},
		Data:      capture.Data{Class: capture.ClassMetadata, Redactions: []capture.Redaction{}},
	})
	if !captureIsOff(off) {
		t.Errorf("cleanup could not turn capture off: %s", describeSubmitResult(off))
	}
	if err := waitForOwnerRelease(ctx, client.Directory); err != nil {
		t.Errorf("cleanup did not observe owner release: %v", err)
	}
}

// captureIsOff accepts a recorded capture-off, or the disabled rejection that a
// repeated capture-off gets after an earlier attempt already turned capture off.
func captureIsOff(result capture.SubmitResult) bool {
	disabled := capture.Gap{Reason: capture.GapDisabled, Remedy: capture.RemedyEnable}
	return result.Outcome == capture.OutcomeRecorded ||
		result.Outcome == capture.OutcomeRejected && result.Gap != nil && *result.Gap == disabled
}

func describeSubmitResult(result capture.SubmitResult) string {
	gap := "none"
	if result.Gap != nil {
		gap = fmt.Sprintf("%s/%s", result.Gap.Reason, result.Gap.Remedy)
	}
	return fmt.Sprintf("outcome=%s gap=%s", result.Outcome, gap)
}
