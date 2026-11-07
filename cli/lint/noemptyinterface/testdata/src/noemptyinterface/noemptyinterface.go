package noemptyinterface

import (
	_ "database/sql"
	"database/sql/driver"
	"noemptyinterfacealiases"
)

var value any // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"

type emptyFieldHolder struct {
	value interface{} // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"
}

func accept(value any) { // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"
}

func generic[T any](value T) { // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"
}

type genericType[T interface{}] struct { // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"
	value T
}

type namedEmpty interface{} // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"

type aliasEmpty = interface{} // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"

var selectedDynamicValue noemptyinterfacealiases.Dynamic // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"

var selectedDynamicValue2 noemptyinterfacealiases.Dynamic2 // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"

func namedConstraint[T namedEmpty](value T) { // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"
}

func aliasConstraint[T aliasEmpty](value T) { // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"
}

func unionConstraintAnyLast[T ~int | any](value T) { // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"
}

func unionConstraintAnyFirst[T any | ~int](value T) { // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"
}

func embeddedConstraint[T interface{ any }](value T) { // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"
}

type embeddedAny interface {
	any // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"
}

func nestedMapConstraint[T ~map[string]any](value T) { // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"
}

func nestedMethodConstraint[T interface{ M(any) }](value T) { // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"
}

var values = map[string]any{ // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"
	"answer": 42,
}

func parenConstraint[T any](value T) { // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"
}

func parenLiteralConstraint[T interface{}](value T) { // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"
}

func selectedLineConstraint[T noemptyinterfacealiases.
	Dynamic2](value T) { // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"
}

type genericEmpty[T comparable] interface{} // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"

type genericEmptyPair[A comparable, B comparable] interface{} // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"

func indexedConstraint[T genericEmpty[int]](value T) { // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"
}

func indexListConstraint[T genericEmptyPair[int, string]](value T) { // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"
}

func parenIndexedConstraint[T genericEmpty[int]](value T) { // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"
}

func constrainedAny[T interface {
	any // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"
	~int
}](value T) {
}
func constrainedEmpty[T interface {
	interface{} // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"
	~int
}](value T) {
}

type scanner struct{}

func (*scanner) Scan(src any) error { return nil }

type valuer struct{}

func (valuer) Value() (driver.Value, error) { return nil, nil }

type wrongScanner struct{}

func (*wrongScanner) Scan(src any) {} // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"
type scannerWithBody struct{}

func (*scannerWithBody) Scan(src any) error {
	var value any // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"
	_ = value
	return nil
}

func emptyIntersection[T interface {
	any         // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"
	interface{} // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"
}](value T) {
}

type partialRows struct{}

func (partialRows) Next(values []driver.Value) error { return nil } // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"

type completeRows struct{}

func (completeRows) Next(values []driver.Value) error { return nil }
func (completeRows) Columns() []string                { return nil }
func (completeRows) Close() error                     { return nil }

type literalScanner struct{}

func (*literalScanner) Scan(src interface{}) error { return nil }
