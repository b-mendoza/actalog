package nohiddentestsignal

import (
	"testing"
	"time"
)

func TestHiddenSignals(t *testing.T) {
	t.Skipf("missing %s", "prerequisite") // want "remove t\\.Skipf"
	var skipNow = t.SkipNow               // want "remove t\\.SkipNow"
	skipNow()
}

func FuzzOutsideTarget(f *testing.F) {
	f.Skip("missing") // want "remove t\\.Skip; skipping hides a missing test prerequisite, so make the prerequisite explicit and fail when it is missing"
	f.Fuzz(func(t *testing.T, value string) {
		sleep := time.Sleep // want "replace time\\.Sleep with synchronization"
		sleep(time.Second)
	})
}
