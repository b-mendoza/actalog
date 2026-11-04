package main

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/require"

	"actalog/internal/bindings"
	"actalog/internal/config"
)

func TestRunReturnsInvalidConfiguration(t *testing.T) {
	t.Setenv("PORT", "0")
	t.Setenv("POSTHOG_PROJECT_TOKEN", "phc_synthetic_project_token")

	err := run(context.Background(), slog.New(slog.DiscardHandler))

	require.ErrorContains(t, err, "invalid configuration")
	require.ErrorContains(t, err, "Port")
}

func TestNewServerAppliesSettingsAndLogsRequests(t *testing.T) {
	t.Parallel()

	var logs bytes.Buffer
	server := newServer(config.Config{Port: 0}, slog.New(slog.NewJSONHandler(&logs, nil)), nil)

	require.Equal(t, ":0", server.Addr)
	require.Equal(t, readHeaderTimeout, server.ReadHeaderTimeout)

	request := httptest.NewRequest(http.MethodGet, "/api/health", http.NoBody)
	recorder := httptest.NewRecorder()
	server.Handler.ServeHTTP(recorder, request)

	require.Equal(t, http.StatusOK, recorder.Code)
	require.Equal(t, "application/json", recorder.Header().Get("Content-Type"))
	require.True(t, bytes.Equal([]byte("{\"status\":\"reachable\"}\n"), recorder.Body.Bytes()),
		"health response must match the exact wire bytes, including the final newline")

	require.Contains(t, logs.String(), `"msg":"request completed"`)
	require.Contains(t, logs.String(), `"path":"/api/health"`)
	require.Contains(t, logs.String(), `"status":200`)
}

func TestNewServerHandlesCORSPreflight(t *testing.T) {
	t.Parallel()

	server := newServer(config.Config{Port: 0}, slog.New(slog.DiscardHandler), nil)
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
	server := newServer(config.Config{}, slog.New(logs), nil)
	request := httptest.NewRequest(http.MethodGet, "/api/health", http.NoBody)
	request.Header.Set("X-POSTHOG-DISTINCT-ID", "browser-id")
	request.Header.Set("X-POSTHOG-SESSION-ID", "browser-session")

	require.Panics(t, func() {
		server.Handler.ServeHTTP(&panicResponseWriter{ResponseRecorder: httptest.NewRecorder()}, request)
	})

	require.Len(t, logs.errorBindings, 1)
	require.Equal(t, "browser-id", logs.errorBindings[0].PostHogDistinctID)
	require.Equal(t, "browser-session", logs.errorBindings[0].PostHogSessionID)
}

type contextLogHandler struct {
	slog.Handler
	errorBindings []bindings.Bindings
}

func (*contextLogHandler) Enabled(context.Context, slog.Level) bool { return true }

func (observer *contextLogHandler) Handle(ctx context.Context, record slog.Record) error {
	if record.Level >= slog.LevelError {
		requestBindings, _ := bindings.FromContext(ctx)
		observer.errorBindings = append(observer.errorBindings, requestBindings)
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
	server := newServer(config.Config{}, slog.New(slog.NewJSONHandler(&logs, nil)), nil)
	request := httptest.NewRequest(http.MethodGet, "/api/health", http.NoBody)

	server.Handler.ServeHTTP(writer, request)

	require.Contains(t, logs.String(), `"level":"ERROR","msg":"could not write JSON response","error":"`+responseWriteErr.Error()+`"`)
}

type failingResponseWriter struct {
	*httptest.ResponseRecorder
	err error
}

func (writer *failingResponseWriter) Write([]byte) (int, error) {
	return 0, writer.err
}
