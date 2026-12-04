package nopartialrecordassertnegative

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestAllowedChecks(t *testing.T) {
	records := []logRecord{{Message: "sniffed"}}
	require.Equal(t, []logRecord{{Message: "sniffed"}}, records)
	require.NotContains(t, []string{"a"}, "b")
	require.Contains(t, map[string]logRecord{}, "key")
}

func Contains(t *testing.T, records []logRecord, expected logRecord) {}

func TestOtherPackageFunction(t *testing.T) {
	Contains(t, []logRecord{{}}, logRecord{})
}

func replaceCheck(check *func(require.TestingT, any, any, ...any)) {
	*check = func(require.TestingT, any, any, ...any) {}
}

func TestChangedAliases(t *testing.T) {
	found := require.Contains
	found = func(require.TestingT, any, any, ...any) {}
	found(t, []logRecord{{}}, logRecord{})

	absent := require.NotContains
	replaceCheck(&absent)
	absent(t, []logRecord{{}}, logRecord{})
}

func TestAliasInDifferentFunction(t *testing.T) {
	found := require.Contains
	func() {
		found(t, []logRecord{{}}, logRecord{})
	}()
}

func checkMixedConstraint[S ~[]logRecord | ~[]string](t *testing.T, records S) {
	require.Contains(t, records, logRecord{})
}

func checkEmptyConstraint[S interface {
	~[]logRecord
	~[]string
}](t *testing.T, records S) {
	require.Contains(t, records, logRecord{})
}
