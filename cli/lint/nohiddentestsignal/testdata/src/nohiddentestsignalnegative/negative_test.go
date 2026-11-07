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
	f.Fuzz(func(t *testing.T, value string) {
		if value == "" {
			t.Skip("empty input")
		}
		if value == "short" {
			(t.Skipf)("short %s", value)
		}
		skip := t.SkipNow
		if value == "invalid" {
			skip()
		}
	})
}
