package notestpackagevar

import "testing"

func TestPackageVariableWrites(t *testing.T) {
	download = func() string { return "fake" } // want "pass this test dependency as an argument or set a field on the test instance; writing a package variable changes the dependency for every test and request that runs at the same time"
	counter++                                  // want "pass this test dependency as an argument or set a field on the test instance"
	current.labels["name"] = "value"           // want "pass this test dependency as an argument or set a field on the test instance"
	(*currentPtr).limit = 4                    // want "pass this test dependency as an argument or set a field on the test instance"
}

func TestPackageRangeAssignments(t *testing.T) {
	for counter = range 2 { // want "pass this test dependency as an argument or set a field on the test instance"
	}
	for _, counter = range limitsTable { // want "pass this test dependency as an argument or set a field on the test instance"
	}
}

func TestPackageBuiltinWrites(t *testing.T) {
	delete(current.labels, "name")            // want "pass this test dependency as an argument or set a field on the test instance"
	clear(limitsTable)                        // want "pass this test dependency as an argument or set a field on the test instance"
	copy(limitsTable, []int{2})               // want "pass this test dependency as an argument or set a field on the test instance"
	copy(limits[:], []int{1, 2})              // want "pass this test dependency as an argument or set a field on the test instance"
	copy((*[1]int)(limitsTable)[:], []int{3}) // want "pass this test dependency as an argument or set a field on the test instance"
}
