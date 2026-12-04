package contract

type Receiver[T ~int | ~string] interface {
	Scan(any)
	Put(T)
}
