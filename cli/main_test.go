package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"maps"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"actalog/internal/bindings"
	"actalog/internal/config"
	"actalog/internal/recovery"
)

func TestRunReturnsInvalidConfiguration(t *testing.T) {
	t.Setenv("PORT", "0")
	t.Setenv("POSTHOG_PROJECT_TOKEN", "phc_synthetic_project_token")
	t.Setenv("ACTALOG_DATA_DIR", t.TempDir())

	guard := &localStartupGuard{}
	var logs bytes.Buffer
	err := runHealth(context.Background(), slog.New(slog.NewJSONHandler(&logs, nil)), guard.dependencies())
	guard.assertIdle(t)

	require.ErrorContains(t, err, "invalid configuration")
	require.ErrorContains(t, err, "Port")
	records := readStartupLogs(t, logs.Bytes())
	require.Len(t, records, 1)
	require.Contains(t, records[0].Error, "invalid configuration")
	require.Contains(t, records[0].Error, "Port")
	require.Equal(t, []startupLogRecord{{Level: "ERROR", Message: "actalog stopped", Error: records[0].Error}}, records)
	require.NotContains(t, logs.String(), "phc_synthetic_project_token")
}

func TestNewServerAppliesSettingsAndLogsRequests(t *testing.T) {
	t.Parallel()

	var logs bytes.Buffer
	server := newServer(config.Config{Port: 0}, slog.New(slog.NewJSONHandler(&logs, nil)))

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

	server := newServer(config.Config{Port: 0}, slog.New(slog.DiscardHandler))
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
	server := newServer(config.Config{}, slog.New(logs))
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
	server := newServer(config.Config{}, slog.New(slog.NewJSONHandler(&logs, nil)))
	request := httptest.NewRequest(http.MethodGet, "/api/health", http.NoBody)

	server.Handler.ServeHTTP(writer, request)

	type writeFailureLogRecord struct {
		Level   string `json:"level"`
		Message string `json:"msg"`
		Error   string `json:"error"`
	}
	var records []writeFailureLogRecord
	for line := range bytes.Lines(logs.Bytes()) {
		var record writeFailureLogRecord
		require.NoError(t, json.Unmarshal(line, &record))
		records = append(records, record)
	}
	require.Equal(t, []writeFailureLogRecord{
		{Level: "INFO", Message: "request started"},
		{Level: "ERROR", Message: "could not write JSON response", Error: responseWriteErr.Error()},
		{Level: "INFO", Message: "request completed"},
	}, records)
}

type failingResponseWriter struct {
	*httptest.ResponseRecorder
	err error
}

func (writer *failingResponseWriter) Write([]byte) (int, error) {
	return 0, writer.err
}

func TestDispatchRejectsUnknownCommandWithoutHTTPConfiguration(t *testing.T) {
	t.Setenv("PORT", "invalid")
	t.Setenv("POSTHOG_PROJECT_TOKEN", "invalid_synthetic_credential")
	t.Setenv("ACTALOG_DATA_DIR", "relative")
	guard := &localStartupGuard{}
	var output bytes.Buffer
	code := dispatch(t.Context(), []string{"unknown"}, &output, guard.dependencies())
	require.Equal(t, 1, code)
	assertUsageResult(t, output.Bytes())
	guard.assertIdle(t)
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
			guard := &localStartupGuard{}
			var output bytes.Buffer
			require.Equal(t, 1, dispatch(t.Context(), args, &output, guard.dependencies()))
			var result map[string]json.RawMessage
			require.NoError(t, json.Unmarshal(output.Bytes(), &result))
			require.ElementsMatch(t, []string{"schema_version", "ok", "operation", "operation_id", "snapshot_id", "effect", "error", "conflicts", "log", "next"}, slices.Collect(maps.Keys(result)))
			require.JSONEq(t, `"usage"`, string(result["operation"]))
			require.JSONEq(t, `[]`, string(result["conflicts"]))
			var failure recovery.CommandError
			require.NoError(t, json.Unmarshal(result["error"], &failure))
			require.Equal(t, "INVALID_INPUT", failure.Code)
			guard.assertIdle(t)
		})
	}
}

func TestDispatchReportsLocalConfigurationFailure(t *testing.T) {
	t.Setenv("PORT", "8080")
	t.Setenv("POSTHOG_PROJECT_TOKEN", "phc_synthetic_project_token")
	t.Setenv("ACTALOG_DATA_DIR", "relative")
	for _, args := range [][]string{{"snapshot"}, {"rollback", "id"}, {"pg", "snapshot"}, {"pg", "rollback", "id"}} {
		t.Run(fmt.Sprint(args), func(t *testing.T) {
			guard := &localStartupGuard{}
			var output bytes.Buffer
			require.Equal(t, 1, dispatch(t.Context(), args, &output, guard.dependencies()))
			var result recovery.Result
			require.NoError(t, json.Unmarshal(output.Bytes(), &result))
			require.Equal(t, "usage", result.Operation)
			require.False(t, result.OK)
			require.NotNil(t, result.Error)
			require.Equal(t, "INVALID_INPUT", result.Error.Code)
			require.Contains(t, result.Error.Message, "DataDir")
			require.NotContains(t, output.String(), "phc_synthetic_project_token")
			require.Equal(t, "none", result.Effect)
			guard.assertIdle(t)
		})
	}
}

func TestDispatchLocalCommandIgnoresPostHogToken(t *testing.T) {
	t.Setenv("PORT", "8080")
	t.Setenv("POSTHOG_PROJECT_TOKEN", "")
	require.NoError(t, os.Unsetenv("POSTHOG_PROJECT_TOKEN"))
	t.Setenv("ACTALOG_DATA_DIR", t.TempDir())
	for _, testCase := range []struct {
		args       []string
		operation  string
		code       string
		message    string
		log        string
		snapshotID *string
	}{
		{args: []string{"snapshot", "--repo", t.TempDir()}, operation: "git.snapshot", code: "UNSUPPORTED_TARGET", log: "not_attempted"},
		{args: []string{"rollback", "--repo", t.TempDir(), "id"}, operation: "git.rollback", code: "INVALID_INPUT", log: "written"},
		{args: []string{"pg", "snapshot"}, operation: "pg.snapshot", code: "INVALID_INPUT", message: "use a Postgres URL with a host, user, and database", log: "written"},
		{args: []string{"pg", "rollback", "12345678-1234-4234-8234-123456789abc"}, operation: "pg.rollback", code: "INVALID_INPUT", message: "use a Postgres URL with a host, user, and database", log: "written", snapshotID: new("12345678-1234-4234-8234-123456789abc")},
	} {
		t.Run(testCase.operation, func(t *testing.T) {
			guard := &localStartupGuard{}
			var output bytes.Buffer
			require.Equal(t, 1, dispatch(t.Context(), testCase.args, &output, guard.dependencies()))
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
			guard.assertIdle(t)
		})
	}
}

func TestDispatchEmptyArgumentsStayLocal(t *testing.T) {
	for _, testCase := range []struct {
		name  string
		token string
		port  string
	}{
		{name: "absent credentials", port: "invalid"},
		//nolint:gosec // This token is synthetic test input, not a credential.
		{name: "valid health settings", token: "phc_synthetic_project_token", port: "8080"},
	} {
		t.Run(testCase.name, func(t *testing.T) {
			t.Setenv("PORT", testCase.port)
			t.Setenv("POSTHOG_PROJECT_TOKEN", testCase.token)
			if testCase.token == "" {
				require.NoError(t, os.Unsetenv("POSTHOG_PROJECT_TOKEN"))
			}
			guard := &localStartupGuard{}
			var output bytes.Buffer
			require.Equal(t, 1, dispatch(t.Context(), nil, &output, guard.dependencies()))
			assertUsageResult(t, output.Bytes())
			guard.assertIdle(t)
		})
	}
}

func TestDispatchRejectsExtraServeArgumentsBeforeConfiguration(t *testing.T) {
	t.Setenv("PORT", "invalid")
	t.Setenv("POSTHOG_PROJECT_TOKEN", "")
	require.NoError(t, os.Unsetenv("POSTHOG_PROJECT_TOKEN"))
	guard := &localStartupGuard{}
	var output bytes.Buffer
	require.Equal(t, 1, dispatch(t.Context(), []string{"serve", "extra"}, &output, guard.dependencies()))
	assertUsageResult(t, output.Bytes())
	guard.assertIdle(t)
}

func TestDispatchServeValidatesHealthConfiguration(t *testing.T) {
	t.Setenv("PORT", "8080")
	t.Setenv("POSTHOG_PROJECT_TOKEN", "")
	require.NoError(t, os.Unsetenv("POSTHOG_PROJECT_TOKEN"))
	guard := &localStartupGuard{}
	var output bytes.Buffer
	require.Equal(t, 1, dispatch(t.Context(), []string{"serve"}, &output, guard.dependencies()))
	records := readStartupLogs(t, output.Bytes())
	require.Len(t, records, 1)
	require.Contains(t, records[0].Error, "invalid configuration")
	require.Contains(t, records[0].Error, "PostHogProjectToken")
	require.Equal(t, []startupLogRecord{{Level: "ERROR", Message: "actalog stopped", Error: records[0].Error}}, records)
	guard.assertIdle(t)
}

func assertUsageResult(t *testing.T, output []byte) {
	t.Helper()
	var result recovery.Result
	require.NoError(t, json.Unmarshal(output, &result))
	require.Equal(t, "usage", result.Operation)
	require.False(t, result.OK)
	require.NotNil(t, result.Error)
	require.Equal(t, "INVALID_INPUT", result.Error.Code)
	require.Contains(t, result.Error.Message, "serve")
	require.NotContains(t, string(output), "synthetic_credential")
	require.NotContains(t, string(output), "phc_synthetic_project_token")
	require.NotContains(t, string(output), "actalog stopped")
	require.NotContains(t, string(output), "actalog listening")
	require.Regexp(t, `^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`, result.OperationID)
	require.Equal(t, 1, result.SchemaVersion)
	require.Nil(t, result.SnapshotID)
	require.Empty(t, result.Conflicts)
	require.Equal(t, "none", result.Effect)
	require.Equal(t, "not_attempted", result.Log)
	require.NotNil(t, result.Next)
	require.Equal(t, "correct_input", result.Next.Action)
}

// Construction is the first prohibited action. The returned runtime also detects
// downstream use if a regression enters health mode despite this guard.
type localStartupGuard struct {
	slog.Handler
	constructs    int
	httpStarts    int
	exportingLogs int
	shutdowns     int
}

func (guard *localStartupGuard) dependencies() startupDependencies {
	return startupDependencies{newTelemetry: guard.newTelemetry, runHTTP: guard.runHTTP}
}

func (guard *localStartupGuard) newTelemetry(context.Context, string, *slog.Logger) (healthRuntime, error) {
	guard.constructs++
	return healthRuntime{logger: slog.New(guard), shutdown: guard.shutdown}, nil
}

func (guard *localStartupGuard) runHTTP(context.Context, *http.Server, *slog.Logger) error {
	guard.httpStarts++
	return errors.New("forbidden health startup")
}

func (guard *localStartupGuard) shutdown() error {
	guard.shutdowns++
	return nil
}

func (*localStartupGuard) Enabled(context.Context, slog.Level) bool { return true }

func (guard *localStartupGuard) Handle(context.Context, slog.Record) error {
	guard.exportingLogs++
	return nil
}

func (guard *localStartupGuard) assertIdle(t *testing.T) {
	t.Helper()
	require.Zero(t, guard.constructs, "local dispatch constructed telemetry")
	require.Zero(t, guard.httpStarts, "local dispatch started HTTP")
	require.Zero(t, guard.exportingLogs, "local dispatch used the exporting logger")
	require.Zero(t, guard.shutdowns, "local dispatch closed telemetry")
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

// These callers supply process inputs only. They do not implement adapter protocols.
type localInvocation struct {
	ctx    context.Context
	args   []string
	output bytes.Buffer
}

func TestDispatchSnapshotAndRollbackStayLocal(t *testing.T) {
	for _, token := range []string{"", "phc_synthetic_project_token"} {
		t.Run(token, func(t *testing.T) {
			repo := newDispatchRepository(t)
			dataDir := t.TempDir()
			t.Setenv("ACTALOG_DATA_DIR", dataDir)
			t.Setenv("POSTHOG_PROJECT_TOKEN", token)
			if token == "" {
				require.NoError(t, os.Unsetenv("POSTHOG_PROJECT_TOKEN"))
			}
			t.Setenv("PORT", "invalid")
			file := filepath.Join(repo, "file.txt")
			require.NoError(t, os.WriteFile(file, []byte("saved\n"), 0o600))
			guard := &localStartupGuard{}
			hookCall := localInvocation{ctx: t.Context(), args: []string{"snapshot", "--repo", repo}}
			require.Equal(t, 0, dispatch(hookCall.ctx, hookCall.args, &hookCall.output, guard.dependencies()))
			var captured recovery.Result
			require.NoError(t, json.Unmarshal(hookCall.output.Bytes(), &captured))
			require.True(t, captured.OK)
			require.Equal(t, "git.snapshot", captured.Operation)
			require.Equal(t, "completed", captured.Effect)
			require.Equal(t, "written", captured.Log)
			require.NotNil(t, captured.SnapshotID)
			require.Equal(t, captured.OperationID, *captured.SnapshotID)
			require.Regexp(t, `^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`, *captured.SnapshotID)
			require.FileExists(t, filepath.Join(dataDir, "git", "snapshots", *captured.SnapshotID+".bundle"))
			//nolint:gosec // Read only the file in the temporary test repository.
			content, err := os.ReadFile(file)
			require.NoError(t, err)
			require.Equal(t, "saved\n", string(content))
			require.NotContains(t, hookCall.output.String(), "phc_synthetic_project_token")
			guard.assertIdle(t)

			t.Setenv("POSTHOG_PROJECT_TOKEN", "phc_synthetic_project_token")
			require.NoError(t, os.WriteFile(file, []byte("base\n"), 0o600))
			mcpCall := localInvocation{ctx: t.Context(), args: []string{"rollback", "--repo", repo, *captured.SnapshotID}}
			require.Equal(t, 0, dispatch(mcpCall.ctx, mcpCall.args, &mcpCall.output, guard.dependencies()))
			var restored recovery.Result
			require.NoError(t, json.Unmarshal(mcpCall.output.Bytes(), &restored))
			require.True(t, restored.OK)
			require.Equal(t, "git.rollback", restored.Operation)
			require.Equal(t, "completed", restored.Effect)
			require.Equal(t, "written", restored.Log)
			require.Equal(t, captured.SnapshotID, restored.SnapshotID)
			//nolint:gosec // Read only the file in the temporary test repository.
			content, err = os.ReadFile(file)
			require.NoError(t, err)
			require.Equal(t, "saved\n", string(content))
			//nolint:gosec // Read only the result log in the temporary test store.
			log, err := os.ReadFile(filepath.Join(dataDir, "git", "log.jsonl"))
			require.NoError(t, err)
			require.NotContains(t, string(log), "phc_synthetic_project_token")
			var results []recovery.Result
			for line := range bytes.Lines(log) {
				var result recovery.Result
				require.NoError(t, json.Unmarshal(line, &result))
				results = append(results, result)
			}
			require.Equal(t, []recovery.Result{captured, restored}, results)
			require.NotContains(t, mcpCall.output.String(), "phc_synthetic_project_token")
			guard.assertIdle(t)
		})
	}
}

func TestDispatchRecoveryFailureIgnoresMalformedHealthToken(t *testing.T) {
	t.Setenv("ACTALOG_DATA_DIR", t.TempDir())
	t.Setenv("POSTHOG_PROJECT_TOKEN", "invalid_synthetic_credential")
	t.Setenv("PORT", "8080")
	guard := &localStartupGuard{}
	var output bytes.Buffer
	require.Equal(t, 1, dispatch(t.Context(), []string{"snapshot", "--repo", t.TempDir()}, &output, guard.dependencies()))
	var result recovery.Result
	require.NoError(t, json.Unmarshal(output.Bytes(), &result))
	require.Equal(t, "git.snapshot", result.Operation)
	require.False(t, result.OK)
	require.NotNil(t, result.Error)
	require.Equal(t, "UNSUPPORTED_TARGET", result.Error.Code)
	require.Equal(t, "none", result.Effect)
	require.NotContains(t, output.String(), "invalid_synthetic_credential")
	guard.assertIdle(t)
}

func TestDispatchOutputFailureKeepsCompletedSnapshotLocal(t *testing.T) {
	repo := newDispatchRepository(t)
	dataDir := t.TempDir()
	t.Setenv("ACTALOG_DATA_DIR", dataDir)
	t.Setenv("POSTHOG_PROJECT_TOKEN", "phc_synthetic_project_token")
	require.NoError(t, os.WriteFile(filepath.Join(repo, "file.txt"), []byte("saved\n"), 0o600))
	writer := &failingResponseWriter{err: errors.New("output write sentinel")}
	guard := &localStartupGuard{}
	require.Equal(t, 1, dispatch(t.Context(), []string{"snapshot", "--repo", repo}, writer, guard.dependencies()))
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
	guard.assertIdle(t)
}

func TestDispatchCanceledRecoveryStaysLocal(t *testing.T) {
	repo := newDispatchRepository(t)
	t.Setenv("ACTALOG_DATA_DIR", t.TempDir())
	t.Setenv("POSTHOG_PROJECT_TOKEN", "phc_synthetic_project_token")
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	guard := &localStartupGuard{}
	var output bytes.Buffer
	require.Equal(t, 1, dispatch(ctx, []string{"snapshot", "--repo", repo}, &output, guard.dependencies()))
	var result recovery.Result
	require.NoError(t, json.Unmarshal(output.Bytes(), &result))
	require.Equal(t, "git.snapshot", result.Operation)
	require.False(t, result.OK)
	require.NotNil(t, result.Error)
	require.Equal(t, "UNSUPPORTED_TARGET", result.Error.Code)
	require.Equal(t, "none", result.Effect)
	require.Equal(t, "not_attempted", result.Log)
	require.NotContains(t, output.String(), "phc_synthetic_project_token")
	guard.assertIdle(t)
}

func newDispatchRepository(t *testing.T) string {
	t.Helper()
	t.Setenv("HOME", t.TempDir())
	t.Setenv("GIT_CONFIG_GLOBAL", "/dev/null")
	t.Setenv("GIT_CONFIG_NOSYSTEM", "1")
	path := t.TempDir()
	for _, args := range [][]string{
		{"init", "-b", "main"},
		{"config", "user.name", "Test"},
		{"config", "user.email", "test@example.invalid"},
	} {
		//nolint:gosec // Arguments address only the temporary test repository.
		output, err := exec.CommandContext(t.Context(), "git", append([]string{"-C", path}, args...)...).CombinedOutput()
		require.NoError(t, err, "%s", output)
	}
	require.NoError(t, os.WriteFile(filepath.Join(path, "file.txt"), []byte("base\n"), 0o600))
	for _, args := range [][]string{{"add", "file.txt"}, {"commit", "-m", "base"}} {
		//nolint:gosec // Arguments address only the temporary test repository.
		output, err := exec.CommandContext(t.Context(), "git", append([]string{"-C", path}, args...)...).CombinedOutput()
		require.NoError(t, err, "%s", output)
	}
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
