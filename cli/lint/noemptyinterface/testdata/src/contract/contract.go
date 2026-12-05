package contract

type Receiver[T ~int | ~string] interface {
	Scan(any)
	Put(T)
}

func Register(subject interface{ Receive(any) }) {}

func RegisterAll[T ~int](subjects ...interface {
	Collect(any)
	Number(T)
}) {
}

type Options struct {
	Handlers map[string]interface{ Handle(any) }
}

type HandlerOption struct {
	Handler interface{ Serve(any) }
}

func RegisterConstrained[T interface{ Accept(any) }]() {}

func Identity[T any](value T) T { return value }

func RegisterNonBasic[T interface {
	~struct{}
	Required(any)
}]() {
}
