package httpx

import (
	"cmp"
	"io"
	"log/slog"
	"net/http"
	"time"

	"github.com/felixge/httpsnoop"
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

			recorder := &responseMetrics{}
			defer logRequestCompletion(logger, r, recorder, startedAt)
			next.ServeHTTP(httpsnoop.Wrap(w, httpsnoop.Hooks{
				WriteHeader: recorder.writeHeader,
				Write:       recorder.write,
				ReadFrom:    recorder.readFrom,
				Flush:       recorder.flush,
				FlushError:  recorder.flushError,
			}), r)
		})
	}
}

func logRequestCompletion(logger *slog.Logger, request *http.Request, recorder *responseMetrics, startedAt time.Time) {
	recovered := recover()
	level := slog.LevelInfo
	if recorder.status == 0 {
		recorder.status = http.StatusOK
		if recovered != nil {
			recorder.status = http.StatusInternalServerError
		}
	}
	if recovered != nil {
		level = slog.LevelError
	}

	attrs := []slog.Attr{
		slog.String(logKeyMethod, request.Method),
		slog.String(logKeyPath, request.URL.Path),
		slog.Int(logKeyStatus, recorder.status),
		slog.Int64(logKeyBytes, recorder.bytesWritten),
		slog.Int64(logKeyDurationMS, time.Since(startedAt).Milliseconds()),
	}
	if recovered != nil {
		attrs = append(attrs, slog.Bool(logKeyPanicked, true))
	}
	logger.LogAttrs(request.Context(), level, "request completed", attrs...)
	if recovered != nil {
		panic(http.ErrAbortHandler)
	}
}

// responseMetrics supplies hooks, not a ResponseWriter. httpsnoop preserves the
// writer's optional interfaces; its CaptureMetrics does not track flush commits.
// A zero status means that no final header has been written.
type responseMetrics struct {
	bytesWritten int64
	status       int
}

func (m *responseMetrics) writeHeader(next httpsnoop.WriteHeaderFunc) httpsnoop.WriteHeaderFunc {
	return func(code int) {
		next(code)
		// Unlike other 1xx responses, 101 commits the final header in net/http.
		if code >= http.StatusOK || code == http.StatusSwitchingProtocols {
			m.status = cmp.Or(m.status, code)
		}
	}
}

func (m *responseMetrics) write(next httpsnoop.WriteFunc) httpsnoop.WriteFunc {
	return func(body []byte) (int, error) {
		n, err := next(body)
		m.status = cmp.Or(m.status, http.StatusOK)
		m.bytesWritten += int64(n)
		return n, err
	}
}

func (m *responseMetrics) readFrom(next httpsnoop.ReadFromFunc) httpsnoop.ReadFromFunc {
	return func(reader io.Reader) (int64, error) {
		n, err := next(reader)
		if n > 0 {
			m.status = cmp.Or(m.status, http.StatusOK)
		}
		m.bytesWritten += n
		return n, err
	}
}

func (m *responseMetrics) flush(next httpsnoop.FlushFunc) httpsnoop.FlushFunc {
	return func() {
		next()
		m.status = cmp.Or(m.status, http.StatusOK)
	}
}

func (m *responseMetrics) flushError(next httpsnoop.FlushErrorFunc) httpsnoop.FlushErrorFunc {
	return func() error {
		err := next()
		m.status = cmp.Or(m.status, http.StatusOK)
		return err
	}
}
