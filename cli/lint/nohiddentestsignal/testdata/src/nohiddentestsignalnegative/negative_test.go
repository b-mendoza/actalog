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

func FuzzAliased(f *testing.F) {
	fuzz := f.Fuzz
	fuzz(func(t *testing.T, data string) { t.Skip("unsupported input") })
}

func FuzzMethodExpression(f *testing.F) {
	(*testing.F).Fuzz(f, func(t *testing.T, data string) { t.Skip("unsupported input") })
}
