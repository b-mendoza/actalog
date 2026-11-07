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
	"slices"
	"testing"

	"github.com/stretchr/testify/require"

	"actalog/internal/bindings"
	"actalog/internal/config"
	"actalog/internal/recovery"
)

func TestRunReturnsInvalidConfiguration(t *testing.T) {
	t.Setenv("PORT", "0")
	t.Setenv("POSTHOG_PROJECT_TOKEN", "phc_synthetic_project_token")
	t.Setenv("ACTALOG_DATA_DIR", t.TempDir())

	err := run(context.Background(), slog.New(slog.DiscardHandler))

	require.ErrorContains(t, err, "invalid configuration")
	require.ErrorContains(t, err, "Port")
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
	t.Setenv("POSTHOG_PROJECT_TOKEN", "")
	t.Setenv("ACTALOG_DATA_DIR", "relative")
	var output bytes.Buffer
	code := dispatch(context.Background(), []string{"unknown"}, &output)
	require.Equal(t, 1, code)
	var result recovery.Result
	require.NoError(t, json.Unmarshal(output.Bytes(), &result))
	require.Equal(t, "usage", result.Operation)
	require.False(t, result.OK)
	require.NotNil(t, result.Error)
	require.Equal(t, "INVALID_INPUT", result.Error.Code)
	require.Contains(t, result.Error.Message, "usage:")
	require.NotContains(t, output.String(), "actalog stopped")
	require.Regexp(t, `^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`, result.OperationID)
	require.Equal(t, 1, result.SchemaVersion)
	require.Nil(t, result.SnapshotID)
	require.Empty(t, result.Conflicts)
	require.Equal(t, "none", result.Effect)
	require.Equal(t, "not_attempted", result.Log)
	require.NotNil(t, result.Next)
}

func TestDispatchUsageWireContract(t *testing.T) {
	t.Setenv("PORT", "8080")
	t.Setenv("POSTHOG_PROJECT_TOKEN", "phc_synthetic_project_token")
	t.Setenv("ACTALOG_DATA_DIR", t.TempDir())
	for _, args := range [][]string{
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
			require.Equal(t, 1, dispatch(context.Background(), args, &output))
			var result map[string]json.RawMessage
			require.NoError(t, json.Unmarshal(output.Bytes(), &result))
			require.ElementsMatch(t, []string{"schema_version", "ok", "operation", "operation_id", "snapshot_id", "effect", "error", "conflicts", "log", "next"}, slices.Collect(maps.Keys(result)))
			require.JSONEq(t, `"usage"`, string(result["operation"]))
			require.JSONEq(t, `[]`, string(result["conflicts"]))
			var failure recovery.CommandError
			require.NoError(t, json.Unmarshal(result["error"], &failure))
			require.Equal(t, "INVALID_INPUT", failure.Code)
		})
	}
}

func TestDispatchReportsLocalConfigurationFailure(t *testing.T) {
	t.Setenv("PORT", "8080")
	t.Setenv("POSTHOG_PROJECT_TOKEN", "phc_synthetic_project_token")
	t.Setenv("ACTALOG_DATA_DIR", "relative")
	for _, args := range [][]string{{"snapshot"}, {"rollback", "id"}, {"pg", "snapshot"}, {"pg", "rollback", "id"}} {
		t.Run(fmt.Sprint(args), func(t *testing.T) {
			var output bytes.Buffer
			require.Equal(t, 1, dispatch(context.Background(), args, &output))
			var result recovery.Result
			require.NoError(t, json.Unmarshal(output.Bytes(), &result))
			require.Equal(t, "usage", result.Operation)
			require.False(t, result.OK)
			require.NotNil(t, result.Error)
			require.Equal(t, "INVALID_INPUT", result.Error.Code)
			require.Contains(t, result.Error.Message, "configuration")
			require.Contains(t, result.Error.Message, "DataDir")
			require.Equal(t, "none", result.Effect)
		})
	}
}

func TestDispatchLocalCommandRequiresPostHogToken(t *testing.T) {
	t.Setenv("PORT", "8080")
	t.Setenv("POSTHOG_PROJECT_TOKEN", "")
	require.NoError(t, os.Unsetenv("POSTHOG_PROJECT_TOKEN"))
	t.Setenv("ACTALOG_DATA_DIR", t.TempDir())
	for _, args := range [][]string{{"snapshot", "--repo", t.TempDir()}, {"rollback", "--repo", t.TempDir(), "id"}, {"pg", "snapshot"}, {"pg", "rollback", "id"}} {
		t.Run(fmt.Sprint(args), func(t *testing.T) {
			var output bytes.Buffer
			require.Equal(t, 1, dispatch(context.Background(), args, &output))
			var result recovery.Result
			require.NoError(t, json.Unmarshal(output.Bytes(), &result))
			require.Equal(t, "usage", result.Operation)
			require.False(t, result.OK)
			require.NotNil(t, result.Error)
			require.Equal(t, "INVALID_INPUT", result.Error.Code)
			require.Contains(t, result.Error.Message, "invalid configuration")
			require.Contains(t, result.Error.Message, "PostHogProjectToken")
			require.Equal(t, "none", result.Effect)
			require.Equal(t, "not_attempted", result.Log)
			require.Nil(t, result.SnapshotID)
			require.Empty(t, result.Conflicts)
			require.NotNil(t, result.Next)
			require.Equal(t, "correct_input", result.Next.Action)
		})
	}
}
