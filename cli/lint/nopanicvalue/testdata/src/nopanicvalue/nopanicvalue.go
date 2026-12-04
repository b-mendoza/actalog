package nopanicvalue

import "net/http"

type request = http.Request
type requestAlias = *request

var sharedPanicValue any

func storeSharedPanicValue() {
	sharedPanicValue =
		recover() // want "a panic value can contain private data"
}

func storeDirectPanicValue(values []any) {
	values[0] = recover() // want "a panic value can contain private data"
}

func storePanicValue(values []any) {
	var recovered = recover()
	values[0] = recovered // want "^a panic value can contain private data; compare it without disclosure and record only that a panic occurred; in HTTP code, call panic[(]http[.]ErrAbortHandler[)] instead of re-raising the recovered value, because net/http writes that value to Server[.]ErrorLog$"
}

func assignPanicValue() (result any) {
	result =
		recover() // want "a panic value can contain private data"
	return
}

var httpPanic = func(w http.ResponseWriter) {
	recovered := recover()
	panic(recovered) // want "a panic value can contain private data"
}

func httpClosure(r requestAlias) {
	defer func() {
		recovered := recover()
		panic(recovered) // want "a panic value can contain private data"
	}()
}

func printParenthesizedPanicValue() {
	recovered := (recover())
	println(recovered) // want "a panic value can contain private data"
}

func shadowedPanicValue() {
	panic := func(any) {}
	recovered := recover()
	panic(recovered) // want "a panic value can contain private data"
}
