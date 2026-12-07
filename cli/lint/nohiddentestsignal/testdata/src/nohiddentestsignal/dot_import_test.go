package nohiddentestsignal

import (
	"testing"
	. "time"
)

func TestDotImportedSleepValue(t *testing.T) {
	sleep := Sleep // want "replace time\\.Sleep"
	sleep(Second)
}
