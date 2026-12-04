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

func compareParenthesizedRecover() {
	recovered := (recover())
	if recovered == nil {
		return
	}
}

func discardParenthesizedRecover() { _ = (recover()) }

func discardBoundValue() {
	recovered := recover()
	_, keep := (recovered), true
	if keep {
		return
	}
}

func overwritePanicValue() {
	recovered := recover()
	recovered = "public"
	if recovered == nil {
		return
	}
}

func overwritePanicValueInRange(values []any) {
	recovered := recover()
	for recovered = range values {
		if recovered == nil {
			return
		}
	}
}

func discardDeferredRecover() { defer recover() }

func comparePanicValueInSwitch() {
	switch recover() {
	case nil:
		return
	}
}

func comparePanicValueInCase(want any) {
	recovered := recover()
	switch want {
	case recovered:
		return
	}
}

func shadowedRecover() string {
	recover := func() string { return "not a builtin" }
	return recover()
}
