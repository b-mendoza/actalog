package contract

type Receiver[T ~int | ~string] interface {
	Scan(any)
	Put(T)
}

func Register(subject interface{ Receive(any) }) {}

type Options struct {
	Handlers map[string]interface{ Handle(any) }
}

type HandlerOption struct {
	Handler interface{ Serve(any) }
}

func Identity[T any](value T) T { return value }
