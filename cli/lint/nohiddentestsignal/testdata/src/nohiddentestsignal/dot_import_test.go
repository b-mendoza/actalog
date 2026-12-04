package nohiddentestsignal

import (
	"testing"
	. "time"
)

func TestDotImportedSleep(t *testing.T) {
	Sleep(Second) // want "replace time\\.Sleep"
}

func TestDotImportedSleepValue(t *testing.T) {
	sleep := Sleep // want "replace time\\.Sleep"
	sleep(Second)
}
