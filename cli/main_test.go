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
	t.Setenv("POSTHOG_PROJECT_TOKEN", "")
	t.Setenv("ACTALOG_DATA_DIR", "relative")
	guard := &localStartupGuard{}
	var output bytes.Buffer
	code := dispatch(t.Context(), []string{"unknown"}, &output, guard.dependencies())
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
	guard.assertIdle(t)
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
			require.Contains(t, result.Error.Message, "configuration")
			require.Contains(t, result.Error.Message, "DataDir")
			require.Equal(t, "none", result.Effect)
			guard.assertIdle(t)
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
			guard := &localStartupGuard{}
			var output bytes.Buffer
			require.Equal(t, 1, dispatch(t.Context(), args, &output, guard.dependencies()))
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
			guard.assertIdle(t)
		})
	}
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
