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

func compareRecoverAssignedToParenthesizedVariable() {
	defer func() {
		var recovered any
		(recovered) = recover()
		if recovered == nil {
			return
		}
	}()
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

func comparePanicValueInTaglessCase() {
	recovered := recover()
	switch {
	case recovered:
		return
	}
}

func shadowedRecover() string {
	recover := func() string { return "not a builtin" }
	return recover()
}

func overwriteRangeValue(values []any) {
	recovered := recover()
	for _, recovered = range values {
		if recovered == nil {
			return
		}
	}
}

func overwriteWithShortDeclaration() {
	recovered := recover()
	recovered, fresh := nil, 1
	if recovered == nil && fresh == 1 {
		return
	}
}

func rethrowWithScalar(_ int) {
	recovered := recover()
	panic(recovered)
}

type Request struct{}

func rethrowWithLocalRequest(_ *Request) {
	recovered := recover()
	panic(recovered)
}
