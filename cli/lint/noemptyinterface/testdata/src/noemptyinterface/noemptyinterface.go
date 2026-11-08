package noemptyinterface

import (
	"database/sql/driver"

	_ "noemptyinterfacealiases"
)

type namedEmpty interface{} // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"

func namedConstraint[T namedEmpty](value T) {} // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"

type scannerWithBody struct{}

func (*scannerWithBody) Scan(src any) error {
	var value any // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"
	_ = value
	return nil
}

type partialRows struct{}

func (partialRows) Next(values []driver.Value) error { return nil } // want "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"

type completeRows struct{}

func (completeRows) Next(values []driver.Value) error { return nil }
func (completeRows) Columns() []string                { return nil }
func (completeRows) Close() error                     { return nil }
