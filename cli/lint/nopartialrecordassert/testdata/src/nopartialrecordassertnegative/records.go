package nopartialrecordassertnegative

import "github.com/stretchr/testify/require"

type logRecord struct {
	Message string
}

func productionHelper(t require.TestingT, records []logRecord) {
	require.Contains(t, records, logRecord{})
}

type privateAssertions struct{ *require.Assertions }

type WrappedAssertions struct{ privateAssertions }

func (WrappedAssertions) Equal() {}

type OpaqueAssertions struct {
	privateAssertions
	Assertions string
	Equal      string
}

type otherAssertions struct{ Assertions string }

type AmbiguousAssertions struct {
	otherAssertions
	privateAssertions
}

func (AmbiguousAssertions) Equal() {}
