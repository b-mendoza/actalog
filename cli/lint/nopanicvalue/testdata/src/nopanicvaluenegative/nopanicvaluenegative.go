package nopanicvaluenegative

import "net/http"

func recordPanic() {
	recovered := recover()
	if recovered != nil {
		panic(recovered)
	}
	if nil == (recovered) {
		return
	}
}

func discardPanic() {
	recover()
	_ = recover()
}

func comparePanicValues(r *http.Request, sentinel error) {
	recovered := recover()
	if recovered == http.ErrAbortHandler {
		panic(http.ErrAbortHandler)
	}
	if sentinel != (recovered) {
		return
	}
	if recover() != sentinel {
		return
	}
}
