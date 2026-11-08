package httpx_test

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"actalog/internal/httpx"
)

func TestRequestLoggerLogsRequestLifecycle(t *testing.T) {
	t.Parallel()

	responseBody := "created-response-secret"

	var logs bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&logs, nil))
	handler := httpx.RequestLogger(logger)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusCreated)
		_, err := w.Write([]byte(responseBody))
		assert.NoError(t, err)
	}))

	request := httptest.NewRequest(http.MethodPost, "/api/health?token=query-secret", bytes.NewBufferString("request-body-secret"))
	request.Header.Set("User-Agent", "actalog-test")
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)

	require.Equal(t, http.StatusCreated, recorder.Code)
	require.Equal(t, responseBody, recorder.Body.String())

	records := readJSONLogRecords(t, logs.Bytes())
	require.Equal(t, []logRecord{
		{Msg: "request started", Level: "INFO", Method: http.MethodPost, Path: "/api/health", RemoteAddr: request.RemoteAddr, UserAgent: "actalog-test"},
		{Msg: "request completed", Level: "INFO", Method: http.MethodPost, Path: "/api/health", Status: new(http.StatusCreated), Bytes: new(len(responseBody)), DurationRecorded: true},
	}, records)
	require.NotContains(t, logs.String(), "query-secret")
	require.NotContains(t, logs.String(), "request-body-secret")
	require.NotContains(t, logs.String(), responseBody)
}

func TestRequestLoggerDefaultsStatusToOKWhenHandlerWritesNothing(t *testing.T) {
	t.Parallel()

	var logs bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&logs, nil))
	handler := httpx.RequestLogger(logger)(http.HandlerFunc(func(_ http.ResponseWriter, _ *http.Request) {}))

	request := httptest.NewRequest(http.MethodGet, "/api/health", http.NoBody)
	handler.ServeHTTP(httptest.NewRecorder(), request)

	records := readJSONLogRecords(t, logs.Bytes())
	require.Equal(t, []logRecord{
		{Msg: "request started", Level: "INFO", Method: http.MethodGet, Path: "/api/health", RemoteAddr: request.RemoteAddr},
		{Msg: "request completed", Level: "INFO", Method: http.MethodGet, Path: "/api/health", Status: new(http.StatusOK), Bytes: new(0), DurationRecorded: true},
	}, records)
}

func TestRequestLoggerLogsPanickedRequests(t *testing.T) {
	t.Parallel()

	t.Run("only early hints", func(t *testing.T) {
		t.Parallel()

		var logs bytes.Buffer
		logger := slog.New(slog.NewJSONHandler(&logs, nil))
		handler := httpx.RequestLogger(logger)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(http.StatusEarlyHints)
			panic(errors.New("panic-value-sensitive-marker"))
		}))

		request := httptest.NewRequest(http.MethodGet, "/api/health", http.NoBody)
		request.Header.Set("User-Agent", "actalog-test")
		require.PanicsWithValue(t, http.ErrAbortHandler, func() {
			handler.ServeHTTP(httptest.NewRecorder(), request)
		})

		records := readJSONLogRecords(t, logs.Bytes())
		require.Equal(t, []logRecord{
			{Msg: "request started", Level: "INFO", Method: http.MethodGet, Path: "/api/health", RemoteAddr: request.RemoteAddr, UserAgent: "actalog-test"},
			{Msg: "request completed", Level: "ERROR", Method: http.MethodGet, Path: "/api/health", Status: new(http.StatusInternalServerError), Bytes: new(0), DurationRecorded: true, Panicked: new(true)},
		}, records)
		require.NotContains(t, logs.String(), "panic-value-sensitive-marker")
	})

	t.Run("switching protocols", func(t *testing.T) {
		t.Parallel()

		var logs bytes.Buffer
		logger := slog.New(slog.NewJSONHandler(&logs, nil))
		handler := httpx.RequestLogger(logger)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(http.StatusSwitchingProtocols)
			panic(errors.New("panic-value-sensitive-marker"))
		}))

		request := httptest.NewRequest(http.MethodGet, "/api/health", http.NoBody)
		request.Header.Set("User-Agent", "actalog-test")
		require.PanicsWithValue(t, http.ErrAbortHandler, func() {
			handler.ServeHTTP(httptest.NewRecorder(), request)
		})

		records := readJSONLogRecords(t, logs.Bytes())
		require.Equal(t, []logRecord{
			{Msg: "request started", Level: "INFO", Method: http.MethodGet, Path: "/api/health", RemoteAddr: request.RemoteAddr, UserAgent: "actalog-test"},
			{Msg: "request completed", Level: "ERROR", Method: http.MethodGet, Path: "/api/health", Status: new(http.StatusSwitchingProtocols), Bytes: new(0), DurationRecorded: true, Panicked: new(true)},
		}, records)
		require.NotContains(t, logs.String(), "panic-value-sensitive-marker")
	})
}

func TestRequestLoggerRecordsFinalStatusAfterEarlyHints(t *testing.T) {
	t.Parallel()

	var logs bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&logs, nil))
	addresses := make(chan string, 1)
	completed := make(chan struct{})
	handler := httpx.RequestLogger(logger)(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		addresses <- r.RemoteAddr
		w.WriteHeader(http.StatusEarlyHints)
		w.WriteHeader(http.StatusCreated)
		_, err := w.Write([]byte("created"))
		assert.NoError(t, err)
	}))
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		handler.ServeHTTP(w, r)
		close(completed)
	}))
	t.Cleanup(server.Close)
	request, err := http.NewRequestWithContext(t.Context(), http.MethodGet, server.URL+"/hints", http.NoBody)
	require.NoError(t, err)
	request.Header.Set("User-Agent", "actalog-test")
	client := server.Client()
	client.Timeout = time.Second
	response, err := client.Do(request)
	require.NoError(t, err)
	body, err := io.ReadAll(response.Body)
	require.NoError(t, response.Body.Close())
	require.NoError(t, err)
	require.Equal(t, "created", string(body))
	assert.Equal(t, http.StatusCreated, response.StatusCode)
	select {
	case <-completed:
	case <-t.Context().Done():
		t.Fatal("request did not complete")
	}
	records := readJSONLogRecords(t, logs.Bytes())
	require.Equal(t, []logRecord{
		{Msg: "request started", Level: "INFO", Method: http.MethodGet, Path: "/hints", RemoteAddr: <-addresses, UserAgent: "actalog-test"},
		{Msg: "request completed", Level: "INFO", Method: http.MethodGet, Path: "/hints", Status: new(http.StatusCreated), Bytes: new(len("created")), DurationRecorded: true},
	}, records)
}

func TestRequestLoggerRecordsStatusCommittedByFlush(t *testing.T) {
	t.Parallel()

	var logs bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&logs, nil))
	addresses := make(chan string, 1)
	completed := make(chan struct{})
	handler := httpx.RequestLogger(logger)(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		addresses <- r.RemoteAddr
		assert.NoError(t, http.NewResponseController(w).Flush())
		w.WriteHeader(http.StatusCreated)
		_, err := w.Write([]byte("flushed"))
		assert.NoError(t, err)
	}))
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		handler.ServeHTTP(w, r)
		close(completed)
	}))
	t.Cleanup(server.Close)
	request, err := http.NewRequestWithContext(t.Context(), http.MethodGet, server.URL+"/flush", http.NoBody)
	require.NoError(t, err)
	request.Header.Set("User-Agent", "actalog-test")
	client := server.Client()
	client.Timeout = time.Second
	response, err := client.Do(request)
	require.NoError(t, err)
	body, err := io.ReadAll(response.Body)
	require.NoError(t, response.Body.Close())
	require.NoError(t, err)
	require.Equal(t, "flushed", string(body))
	select {
	case <-completed:
	case <-t.Context().Done():
		t.Fatal("request did not complete")
	}
	records := readJSONLogRecords(t, logs.Bytes())
	require.Equal(t, []logRecord{
		{Msg: "request started", Level: "INFO", Method: http.MethodGet, Path: "/flush", RemoteAddr: <-addresses, UserAgent: "actalog-test"},
		{Msg: "request completed", Level: "INFO", Method: http.MethodGet, Path: "/flush", Status: new(http.StatusOK), Bytes: new(len("flushed")), DurationRecorded: true},
	}, records)
	require.Equal(t, http.StatusOK, response.StatusCode)
}

type logRecord struct {
	Msg              string  `json:"msg"`
	Level            string  `json:"level"`
	Method           string  `json:"method"`
	Path             string  `json:"path"`
	RemoteAddr       string  `json:"remote_addr"`
	UserAgent        string  `json:"user_agent"`
	Status           *int    `json:"status"`
	Bytes            *int    `json:"bytes"`
	DurationRecorded bool    `json:"-"`
	Panicked         *bool   `json:"panicked"`
	Panic            *string `json:"panic"`
}

func readJSONLogRecords(t *testing.T, data []byte) []logRecord {
	t.Helper()

	var records []logRecord
	for line := range bytes.Lines(data) {
		var record struct {
			logRecord
			DurationMilliseconds *int64 `json:"duration_ms"`
		}
		require.NoError(t, json.Unmarshal(line, &record))
		record.DurationRecorded = record.DurationMilliseconds != nil && *record.DurationMilliseconds >= 0
		records = append(records, record.logRecord)
	}

	return records
}
