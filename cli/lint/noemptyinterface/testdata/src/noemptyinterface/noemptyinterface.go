package noemptyinterface

import (
	"database/sql/driver"

	"contract"
	_ "noemptyinterfacealiases"
)

type namedEmpty interface{} // want "^replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract$"

func namedConstraint[T namedEmpty](value T) {} // want "replace the empty interface"

type scannerWithBody struct{}

func (*scannerWithBody) Scan(src any) error {
	var value any // want "replace the empty interface"
	_ = value
	return nil
}

type partialRows struct{}

func (partialRows) Next(values []driver.Value) error { return nil } // want "replace the empty interface"

type mismatchedAdapter struct{}

func (mismatchedAdapter) Scan(value any)   {} // want "replace the empty interface"
func (mismatchedAdapter) Put(value string) {}

var _ contract.Receiver[int]

type localReceiver struct{}

func (localReceiver) Local(value any) {} // want "replace the empty interface"

func useLocal() {
	_ = contract.Identity[interface{ Local(any) }](localReceiver{}) // want "replace the empty interface"
}

type incompleteGeneric[T ~int] struct{}

func (incompleteGeneric[T]) Scan(value any) {} // want "replace the empty interface"

var _ = incompleteGeneric[int]{}
