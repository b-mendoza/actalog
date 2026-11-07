package nohiddentestsignal

import (
	"testing"
	"time"
)

func TestHiddenSignals(t *testing.T) {
	t.Skip("missing prerequisite")        // want "remove t\\.Skip; skipping hides a missing test prerequisite, so make the prerequisite explicit and fail when it is missing"
	t.Skipf("missing %s", "prerequisite") // want "remove t\\.Skipf; skipping hides a missing test prerequisite, so make the prerequisite explicit and fail when it is missing"
	t.SkipNow()                           // want "remove t\\.SkipNow; skipping hides a missing test prerequisite, so make the prerequisite explicit and fail when it is missing"
	time.Sleep(time.Second)               // want "replace time\\.Sleep with synchronization on the condition that the test needs"
}

func skipThroughInterface(tb testing.TB) {
	tb.Skip("missing prerequisite")        // want "remove t\\.Skip; skipping hides a missing test prerequisite, so make the prerequisite explicit and fail when it is missing"
	tb.Skipf("missing %s", "prerequisite") // want "remove t\\.Skipf; skipping hides a missing test prerequisite, so make the prerequisite explicit and fail when it is missing"
	tb.SkipNow()                           // want "remove t\\.SkipNow; skipping hides a missing test prerequisite, so make the prerequisite explicit and fail when it is missing"
}

func TestIndirectSignals(t *testing.T) {
	(t.Skip)("missing")       // want "remove t\\.Skip"
	(time.Sleep)(time.Second) // want "replace time\\.Sleep"
	skip := t.Skip            // want "remove t\\.Skip"
	skip("missing")
	sleep := time.Sleep // want "replace time\\.Sleep"
	sleep(time.Second)
	var skipNow = t.SkipNow // want "remove t\\.SkipNow"
	skipNow()
}
func FuzzOutsideTarget(f *testing.F) {
	f.Skip("missing") // want "remove t\\.Skip"
	f.Fuzz(func(t *testing.T, value string) {
		time.Sleep(time.Second) // want "replace time\\.Sleep"
	})
}
