package nodeferfunclit

func deferredLiteral(release func()) {
	defer func() { // want "move this deferred cleanup into a named function and defer a call to it; a named function keeps cleanup logic separate from the operation that it follows"
		release()
	}()
}

func deferredParenthesizedLiteral(release func(int)) {
	defer (func(value int) { // want "move this deferred cleanup into a named function and defer a call to it"
		release(value)
	})(1)
}

type cleanup func()

func deferredConvertedLiteral() {
	defer cleanup(func() {})() // want "move this deferred cleanup into a named function and defer a call to it"
}

func deferredLiteralConvertedToTypeParameter[T ~func()]() {
	defer T(func() {})() // want "move this deferred cleanup into a named function and defer a call to it"
}
