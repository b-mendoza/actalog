package noemptyinterfacenegative

import "database/sql/driver"

type any int

var shadowed any

type nonEmpty interface {
	M()
}

type completeRows struct{}

func (completeRows) Next(values []driver.Value) error { return nil }
func (*completeRows) Columns() []string               { return nil }
func (*completeRows) Close() error                    { return nil }
