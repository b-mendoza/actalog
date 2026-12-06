package notestpackagevarnegative

import "testing"

type workflow struct {
	download func() string
}

var (
	shared       = workflow{download: func() string { return "real" }}
	sharedValues = []int{1}
)

func TestLocalWrites(t *testing.T) {
	instance := workflow{download: func() string { return "fake" }}
	instance.download = func() string { return "other fake" }
	var count int
	count++
	_, _ = instance, count
}

func TestLocalRangeAndBuiltinWrites(t *testing.T) {
	local := []int{0}
	var index int
	for index = range sharedValues {
		local[index] = 1
	}
	for _, sharedValues := range local {
		_ = sharedValues
	}
	copy(local, sharedValues)
	clear(local[:1])
	_ = len(sharedValues)

	copy := func([]int, []int) int { return 0 }
	copy(sharedValues, local)
}
