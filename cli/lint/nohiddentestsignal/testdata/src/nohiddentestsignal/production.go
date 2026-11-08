package nohiddentestsignal

import "time"

func allowedOutsideTestFile() {
	time.Sleep(time.Second)
}
