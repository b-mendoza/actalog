package noemptyinterfacenegative

import (
	"database/sql/driver"

	"contract"
)

type any int

var shadowed any

type nonEmpty interface {
	M()
}

type completeRows struct{}

func (completeRows) Next(values []driver.Value) error { return nil }
func (*completeRows) Columns() []string               { return nil }
func (*completeRows) Close() error                    { return nil }

type adapter struct{}

func (adapter) Scan(value interface{}) {}
func (adapter) Put(value int)          {}

var _ contract.Receiver[int] = adapter{}

type genericAdapter[T ~int] struct{}

func (genericAdapter[T]) Scan(value interface{}) {}
func (genericAdapter[T]) Put(value T)            {}

var _ contract.Receiver[int] = genericAdapter[int]{}

type plain struct{}

func (plain) Receive(value interface{}) {}

func use() { contract.Register(plain{}) }

type collector struct{}

func (*collector) Collect(value interface{}) {}
func (*collector) Number(value int)          {}

func useCollectors() { contract.RegisterAll[int](&collector{}) }

type handler struct{}

func (handler) Handle(value interface{}) {}

func useOptions(options contract.Options) {
	options.Handlers["handler"] = handler{}
}

type server struct{}

func (server) Serve(value interface{}) {}

var _ = contract.HandlerOption{server{}}

type acceptor struct{}

func (acceptor) Accept(value interface{}) {}

func useAcceptor() { contract.RegisterConstrained[acceptor]() }

type builtCollector[T ~int] struct{}

func (*builtCollector[T]) Collect(value interface{}) {}
func (*builtCollector[T]) Number(value T)            {}

func newCollectors[T ~int](value T) (*builtCollector[T], *builtCollector[T]) {
	return &builtCollector[T]{}, &builtCollector[T]{}
}

func useBuiltCollectors() { contract.RegisterAll[int](newCollectors(1)) }

type nonBasic struct{}

func (nonBasic) Required(value interface{}) {}

var _ = contract.RegisterNonBasic[nonBasic]
