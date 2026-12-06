package nohiddentestsignal

import (
	"testing"
	"time"
)

func runCallback(callback func()) { callback() }

func TestHiddenSignals(t *testing.T) {
	runCallback(func() {
		(t.Skipf)("missing %s", "prerequisite") // want "remove t\\.Skipf"
	})
	var skipNow = t.SkipNow // want "remove t\\.SkipNow"
	skipNow()
}

func FuzzReassignedAlias(f *testing.F) {
	fuzz := f.Fuzz
	fuzz = func(any) {}
	fuzz(func(t *testing.T, data string) {
		t.Skip("not a fuzz target") // want "remove t\\.Skip"
	})
}

func FuzzRangeReassignedAlias(f *testing.F) {
	fuzz := f.Fuzz
	for _, fuzz = range []func(any){func(any) {}} {
	}
	fuzz(func(t *testing.T, data string) {
		t.Skip("not a fuzz target") // want "remove t\\.Skip"
	})
}

func FuzzIteratorReassignedAlias(f *testing.F) {
	fuzz := f.Fuzz
	replacements := func(yield func(func(any)) bool) { yield(func(any) {}) }
	for fuzz = range replacements {
	}
	fuzz(func(t *testing.T, data string) {
		t.Skip("not a fuzz target") // want "remove t\\.Skip"
	})
}

func replaceFuzz(fuzz *func(any)) { *fuzz = func(any) {} }

func FuzzAddressTakenAlias(f *testing.F) {
	fuzz := f.Fuzz
	replaceFuzz(&fuzz)
	fuzz(func(t *testing.T, data string) {
		t.Skip("not a fuzz target") // want "remove t\\.Skip"
	})
}

func FuzzOutsideTarget(f *testing.F) {
	f.Skip("missing") // want "remove t\\.Skip; skipping hides a missing test prerequisite, so make the prerequisite explicit and fail when it is missing"
	f.Fuzz(func(t *testing.T, value string) {
		sleep := time.Sleep // want "replace time\\.Sleep with synchronization on the condition that the test needs"
		sleep(time.Second)
	})
}

func TestMultilineSkip(t *testing.T) {
	t. // want "remove t[.]Skip"
		Skip("missing")
}

func callbackPair() (int, func(func())) { return 0, runCallback }

func TestTupleAlias(t *testing.T) {
	_, run := callbackPair()
	run(func() { t.Skip("not a fuzz target") }) // want "remove t[.]Skip"
}

func TestOrdinaryCallbackAlias(t *testing.T) {
	run := runCallback
	run(func() { t.Skip("not a fuzz target") }) // want "remove t[.]Skip"
}
