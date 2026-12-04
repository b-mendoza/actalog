package contract

type Receiver[T ~int | ~string] interface {
	Scan(any)
	Put(T)
}

func Register(subject interface{ Receive(any) }) {}

func Identity[T any](value T) T { return value }
