package noemptyinterface

import (
	"database/sql/driver"

	"dotlesscontract"
	"example.com/contract"
	"noemptyinterface/owned"
	_ "noemptyinterfacealiases"
)

type namedEmpty interface{} // want "^replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract$"

func namedConstraint[T namedEmpty](value T) {} // want "replace the empty interface"

func anyConstraint[T any](value T) {} // want "replace the empty interface"

func literalConstraint[T interface{}](value T) {} // want "replace the empty interface"

type scannerWithBody struct{}

func (*scannerWithBody) Scan(src any) error {
	var value any // want "replace the empty interface"
	_ = value
	return nil
}

type partialRows struct{}

func (partialRows) Next(values []driver.Value) error { return nil } // want "replace the empty interface"

type mismatchedScanner struct{}

func (mismatchedScanner) Scan(value any) {} // want "replace the empty interface"

type thirdPartyReceiver struct{}

func (thirdPartyReceiver) Receive(value any) {} // want "replace the empty interface"

var _ contract.Receiver = thirdPartyReceiver{}

type dotlessSink struct{}

func (dotlessSink) Put(value any) {} // want "replace the empty interface"

var _ dotlesscontract.Sink = dotlessSink{}

type ownSink struct{}

func (ownSink) Put(value any) {} // want "replace the empty interface"

var _ owned.Sink = ownSink{}

type wrongAsResult struct{}

func (wrongAsResult) As(target any) error { return nil } // want "replace the empty interface"

type wrongAsParam struct{}

func (wrongAsParam) As(target namedEmpty) bool { return false } // want "replace the empty interface"

type variadicAs struct{}

func (variadicAs) As(target ...any) bool { return false } // want "replace the empty interface"

type wrongAsName struct{}

func (wrongAsName) Is(target any) bool { return false } // want "replace the empty interface"

func As(target any) bool { return false } // want "replace the empty interface"

type asWithBody struct{}

func (asWithBody) As(dst interface{}) bool {
	var value any // want "replace the empty interface"
	_ = value
	return false
}
