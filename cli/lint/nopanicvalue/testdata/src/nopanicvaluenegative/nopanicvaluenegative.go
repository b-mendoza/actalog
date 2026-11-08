package nopanicvaluenegative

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

func shadowedRecover() string {
	recover := func() string { return "not a builtin" }
	return recover()
}
