package nopanicvalue

import (
	"fmt"
	"log/slog"
	"net/http"
)

func logPanicValue(logger *slog.Logger) {
	recovered := recover()
	if recovered != nil {
		logger.Error("panic", "value", recovered) // want "a panic value can contain private data; compare it without disclosure and record only that a panic occurred; in HTTP code, call panic[(]http.ErrAbortHandler[)] instead of re-raising the recovered value, because net/http writes that value to Server.ErrorLog"
	}
}

func formatPanicValue() string {
	return fmt.Sprint(recover()) // want "a panic value can contain private data"
}

func storePanicValue(values []any) {
	var recovered = recover()
	values[0] = recovered // want "a panic value can contain private data"
}

func assignPanicValue() (result any) {
	result = recover() // want "a panic value can contain private data"
	return
}

func httpPanic(w http.ResponseWriter) {
	recovered := recover()
	panic(recovered) // want "call panic[(]http.ErrAbortHandler[)] instead of re-raising the recovered value.*net/http.*Server.ErrorLog"
}
func httpClosure(r *http.Request) {
	defer func() {
		recovered := recover()
		panic(recovered) // want "call panic[(]http.ErrAbortHandler[)] instead of re-raising the recovered value.*net/http.*Server.ErrorLog"
	}()
}
func httpDirect(r *http.Request) {
	panic(recover()) // want "call panic[(]http.ErrAbortHandler[)] instead of re-raising the recovered value.*net/http.*Server.ErrorLog"
}
func assertedPanicValue() string {
	recovered := recover()
	return recovered.(error).Error() // want "a panic value can contain private data"
}
