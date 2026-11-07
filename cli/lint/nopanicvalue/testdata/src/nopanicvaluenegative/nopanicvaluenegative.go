package nopanicvaluenegative

import (
	"log/slog"
	"net/http"
)

func recordPanic(logger *slog.Logger) {
	recovered := recover()
	if recovered != nil {
		logger.Error("panic", slog.Bool("panicked", true))
	}
	if nil == (recovered) {
		return
	}
	panic(recovered)
}

func discardPanic() {
	recover()
	_ = recover()
	if recover() != nil {
		return
	}
}

func comparePanicValues(r *http.Request, sentinel error) {
	recovered := recover()
	if recovered == http.ErrAbortHandler {
		panic(http.ErrAbortHandler)
	}
	if sentinel != (recovered) {
		return
	}
	if recovered == "marker" {
		return
	}
	if recover() != sentinel {
		return
	}
	panic(http.ErrAbortHandler)
}
