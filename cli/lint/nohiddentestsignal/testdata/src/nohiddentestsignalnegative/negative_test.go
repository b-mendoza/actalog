package nohiddentestsignalnegative

import "testing"

type helper struct{}

func (helper) Skip(string) {}

func TestAllowedCalls(t *testing.T) {
	t.Helper()

	var localHelper helper
	localHelper.Skip("not testing.T")
}

func FuzzRejectInput(f *testing.F) {
	f.Fuzz((func(t *testing.T, value string) {
		func() { t.Skip("empty input") }()
	}))
}
