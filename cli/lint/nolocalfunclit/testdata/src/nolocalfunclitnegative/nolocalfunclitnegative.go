package nolocalfunclitnegative

type handler struct {
	callback func()
}

func run(callback func()) {
	callback()
}

func inlineLiterals(instance *handler, callbacks map[string]func()) {
	run(func() {})
	instance.callback = func() {}
	_ = func() {}
	_ = handler{callback: func() {}}
}

func makeCallback(callback func()) func() {
	return callback
}

func assignedNonLiterals(instance *handler) {
	callback := makeCallback(func() {})
	callback()
	(instance.callback) = func() {}
	(_) = func() {}
	boxed := any(func() {})
	_ = boxed
}

func boundConvertedFunction[T ~func()](callback func()) {
	converted := T(callback)
	converted()
}
