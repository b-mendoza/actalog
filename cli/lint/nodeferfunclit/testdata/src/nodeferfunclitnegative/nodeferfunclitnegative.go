package nodeferfunclitnegative

type resource struct{}

func (resource) Close() {}

func deferredNamedCalls(value resource, cancel func()) {
	defer cancel()
	defer value.Close()
	go func() {}()
}

func makeCleanup(cleanup func()) func() {
	return cleanup
}

func deferredReturnedFunction() {
	defer makeCleanup(func() {})()
}

func deferredConvertedFunction[T ~func()](cleanup func()) {
	defer T(cleanup)()
}
