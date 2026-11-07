package noemptyinterface

import (
	_ "database/sql"
	"database/sql/driver"
	"noemptyinterfacealiases"
)

var value any // want "declare the specific type this code handles; the empty interface accepts every value and defers type errors to run time"

type emptyFieldHolder struct {
	value interface{} // want "declare the specific type this code handles; the empty interface accepts every value and defers type errors to run time"
}

func accept(value any) { // want "declare the specific type this code handles; the empty interface accepts every value and defers type errors to run time"
}

func generic[T any](value T) { // want "declare an explicit type constraint; an unconstrained type parameter hides the declaration's real contract"
}

type genericType[T interface{}] struct { // want "declare an explicit type constraint; an unconstrained type parameter hides the declaration's real contract"
	value T
}

type namedEmpty interface{} // want "declare the specific type this code handles; the empty interface accepts every value and defers type errors to run time"

type aliasEmpty = interface{} // want "declare the specific type this code handles; the empty interface accepts every value and defers type errors to run time"

var selectedDynamicValue noemptyinterfacealiases.Dynamic // want "declare the specific type this code handles; the empty interface accepts every value and defers type errors to run time"

var selectedDynamicValue2 noemptyinterfacealiases.Dynamic2 // want "declare the specific type this code handles; the empty interface accepts every value and defers type errors to run time"

func namedConstraint[T namedEmpty](value T) { // want "declare an explicit type constraint; an unconstrained type parameter hides the declaration's real contract"
}

func aliasConstraint[T aliasEmpty](value T) { // want "declare an explicit type constraint; an unconstrained type parameter hides the declaration's real contract"
}

func unionConstraintAnyLast[T ~int | any](value T) { // want "declare an explicit type constraint; an unconstrained type parameter hides the declaration's real contract"
}

func unionConstraintAnyFirst[T any | ~int](value T) { // want "declare an explicit type constraint; an unconstrained type parameter hides the declaration's real contract"
}

func embeddedConstraint[T interface{ any }](value T) { // want "declare an explicit type constraint; an unconstrained type parameter hides the declaration's real contract"
}

type embeddedAny interface {
	any // want "declare the specific type this code handles; the empty interface accepts every value and defers type errors to run time"
}

func nestedMapConstraint[T ~map[string]any](value T) { // want "declare the specific type this code handles; the empty interface accepts every value and defers type errors to run time"
}

func nestedMethodConstraint[T interface{ M(any) }](value T) { // want "declare the specific type this code handles; the empty interface accepts every value and defers type errors to run time"
}

var values = map[string]any{ // want "declare the specific type this code handles; the empty interface accepts every value and defers type errors to run time"
	"answer": 42,
}

func parenConstraint[T any](value T) { // want "declare an explicit type constraint; an unconstrained type parameter hides the declaration's real contract"
}

func parenLiteralConstraint[T interface{}](value T) { // want "declare an explicit type constraint; an unconstrained type parameter hides the declaration's real contract"
}

func selectedLineConstraint[T noemptyinterfacealiases.
	Dynamic2](value T) { // want "declare an explicit type constraint; an unconstrained type parameter hides the declaration's real contract"
}

type genericEmpty[T comparable] interface{} // want "declare the specific type this code handles; the empty interface accepts every value and defers type errors to run time"

type genericEmptyPair[A comparable, B comparable] interface{} // want "declare the specific type this code handles; the empty interface accepts every value and defers type errors to run time"

func indexedConstraint[T genericEmpty[int]](value T) { // want "declare an explicit type constraint; an unconstrained type parameter hides the declaration's real contract"
}

func indexListConstraint[T genericEmptyPair[int, string]](value T) { // want "declare an explicit type constraint; an unconstrained type parameter hides the declaration's real contract"
}

func parenIndexedConstraint[T genericEmpty[int]](value T) { // want "declare an explicit type constraint; an unconstrained type parameter hides the declaration's real contract"
}

func constrainedAny[T interface {
	any // want "remove the redundant any term; the other constraint terms already define the accepted types"
	~int
}](value T) {
}
func constrainedEmpty[T interface {
	interface{} // want "remove the redundant any term"
	~int
}](value T) {
}

type scanner struct{}

func (*scanner) Scan(src any) error { return nil }

type valuer struct{}

func (valuer) Value() (driver.Value, error) { return nil, nil }

type wrongScanner struct{}

func (*wrongScanner) Scan(src any) {} // want "declare the specific type this code handles"
type scannerWithBody struct{}

func (*scannerWithBody) Scan(src any) error {
	var value any // want "declare the specific type this code handles"
	_ = value
	return nil
}

func emptyIntersection[T interface {
	any         // want "an unconstrained type parameter hides"
	interface{} // want "an unconstrained type parameter hides"
}](value T) {
}

type partialRows struct{}

func (partialRows) Next(values []driver.Value) error { return nil } // want "declare the specific type this code handles"

type completeRows struct{}

func (completeRows) Next(values []driver.Value) error { return nil }
func (completeRows) Columns() []string                { return nil }
func (completeRows) Close() error                     { return nil }

type literalScanner struct{}

func (*literalScanner) Scan(src interface{}) error { return nil }
