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

func checkMixedConstraint[S ~[]logRecord | ~[]string](t *testing.T, records S) {
	require.Contains(t, records, logRecord{})
}

func checkEmptyConstraint[S interface {
	~[]logRecord
	~[]string
}](t *testing.T, records S) {
	require.Contains(t, records, logRecord{})
}
