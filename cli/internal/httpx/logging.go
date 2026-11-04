package httpx

import (
	"log/slog"
	"net/http"
	"time"
)

const (
	logKeyMethod     = "method"
	logKeyPath       = "path"
	logKeyRemoteAddr = "remote_addr"
	logKeyUserAgent  = "user_agent"
	logKeyStatus     = "status"
	logKeyBytes      = "bytes"
	logKeyDurationMS = "duration_ms"
	logKeyPanicked   = "panicked"
)

// RequestLogger logs the start and completion of every HTTP request without
// logging request or response bodies.
func RequestLogger(logger *slog.Logger) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			startedAt := time.Now()
			logger.LogAttrs(
				r.Context(),
				slog.LevelInfo,
				"request started",
				slog.String(logKeyMethod, r.Method),
				slog.String(logKeyPath, r.URL.Path),
				slog.String(logKeyRemoteAddr, r.RemoteAddr),
				slog.String(logKeyUserAgent, r.UserAgent()),
			)

			recorder := &loggingResponseWriter{ResponseWriter: w, status: http.StatusOK}
			defer logRequestCompletion(logger, r, recorder, startedAt)
			next.ServeHTTP(recorder, r)
		})
	}
}

func logRequestCompletion(logger *slog.Logger, request *http.Request, recorder *loggingResponseWriter, startedAt time.Time) {
	recovered := recover()
	level := slog.LevelInfo
	if recovered != nil {
		if !recorder.wroteHeader {
			recorder.status = http.StatusInternalServerError
		}
		level = slog.LevelError
	}

	attrs := []slog.Attr{
		slog.String(logKeyMethod, request.Method),
		slog.String(logKeyPath, request.URL.Path),
		slog.Int(logKeyStatus, recorder.status),
		slog.Int(logKeyBytes, recorder.bytesWritten),
		slog.Int64(logKeyDurationMS, time.Since(startedAt).Milliseconds()),
	}
	if recovered != nil {
		attrs = append(attrs, slog.Bool(logKeyPanicked, true))
	}
	logger.LogAttrs(request.Context(), level, "request completed", attrs...)
	if recovered != nil {
		panic(recovered)
	}
}

type loggingResponseWriter struct {
	http.ResponseWriter
	bytesWritten int
	status       int
	wroteHeader  bool
}

func (w *loggingResponseWriter) Write(body []byte) (int, error) {
	w.WriteHeader(http.StatusOK)

	n, err := w.ResponseWriter.Write(body)
	w.bytesWritten += n

	return n, err
}

func (w *loggingResponseWriter) WriteHeader(statusCode int) {
	if w.wroteHeader {
		return
	}

	w.status = statusCode
	w.wroteHeader = true
	w.ResponseWriter.WriteHeader(statusCode)
}

func (w *loggingResponseWriter) Unwrap() http.ResponseWriter {
	return w.ResponseWriter
}
