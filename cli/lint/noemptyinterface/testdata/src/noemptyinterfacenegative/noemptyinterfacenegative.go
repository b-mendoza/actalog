package noemptyinterfacenegative

import (
	"database/sql"
	"database/sql/driver"
)

func shadowed() {
	type any int
	var value any
	_ = value
}

type nonEmpty interface {
	M()
}

type completeRows struct{}

func (completeRows) Next(values []driver.Value) error { return nil }
func (*completeRows) Columns() []string               { return nil }
func (*completeRows) Close() error                    { return nil }

type scanner struct{}

func (*scanner) Scan(src any) error { return nil }

var _ sql.Scanner = (*scanner)(nil)

type genericScanner[T ~int] struct{}

func (*genericScanner[T]) Scan(src any) error { return nil }

var _ sql.Scanner = (*genericScanner[int])(nil)

type asError struct{}

func (asError) Error() string { return "" }

func (asError) As(target any) bool { return false }
