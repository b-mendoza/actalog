package nolocalfunclit

var packageCallback = func() {} // want "write this function literal inline at its call or struct field, or declare a named function; a function stored in a variable moves its captured values away from their use"

func boundLiterals() {
	first, second := (func() {}), 2 // want "write this function literal inline at its call or struct field, or declare a named function"
	_, _ = first, second
}

type cleanup func()

func assignedLiterals() {
	var callback func()
	(callback) = func() {}        // want "write this function literal inline at its call or struct field, or declare a named function"
	callback = cleanup(func() {}) // want "write this function literal inline at its call or struct field, or declare a named function"
	callback()
}

var convertedCallback = (cleanup)((cleanup((func() {})))) // want "write this function literal inline at its call or struct field, or declare a named function"

func boundLiteralConvertedToTypeParameter[T ~func()]() {
	callback := T(func() {}) // want "write this function literal inline at its call or struct field, or declare a named function"
	callback()
}
