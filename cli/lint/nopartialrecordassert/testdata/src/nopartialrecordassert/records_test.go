package nopartialrecordassert

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"nopartialrecordassertnegative"
)

type logRecord struct {
	Message string
}

type testContext struct {
	*testing.T
}

func TestPartialChecks(t *testing.T) {
	records := []logRecord{{Message: "sniffed"}}
	pointers := []*logRecord{{Message: "sniffed"}}
	fixed := [1]logRecord{{Message: "sniffed"}}
	require.Contains(t, records, logRecord{Message: "sniffed"})                            // want "compare the complete slice with require\\.Equal, or with require\\.ElementsMatch when its order is not deterministic; a membership check on a slice of records misses an extra record, such as a false success log"
	require.NotContainsf(t, records, logRecord{Message: "success"}, "message %d", 1)       // want "compare the complete slice with require\\.Equalf, or with require\\.ElementsMatchf"
	require.Containsf(t, pointers, &logRecord{Message: "sniffed"}, "message %d", 1)        // want "compare the complete slice with require\\.Equalf, or with require\\.ElementsMatchf"
	assert.Contains(t, fixed, logRecord{Message: "sniffed"})                               // want "compare the complete array with assert\\.Equal, or with assert\\.ElementsMatch"
	require.New(t).NotContains(records, logRecord{Message: "success"})                     // want "compare the complete slice with require\\.New\\(t\\)\\.Equal, or with require\\.New\\(t\\)\\.ElementsMatch"
	(require.Contains)(t, records, logRecord{Message: "sniffed"})                          // want "compare the complete slice with require\\.Equal, or with require\\.ElementsMatch when"
	(require.New(t).NotContainsf)(records, logRecord{Message: "success"}, "message %d", 1) // want "compare the complete slice with require\\.New\\(t\\)\\.Equalf, or with require\\.New\\(t\\)\\.ElementsMatchf when"
	require.New(&testContext{T: t}).NotContains(records, logRecord{Message: "success"})    // want "compare the complete slice with require\\.New\\(&testContext\\{T: t\\}\\)\\.Equal, or with require\\.New\\(&testContext\\{T: t\\}\\)\\.ElementsMatch when"
}

type helper struct{ *require.Assertions }

func (helper) Equal() {}

func TestShadowedRepair(t *testing.T) {
	h := helper{require.New(t)}
	h.NotContains([]logRecord{{}}, logRecord{}) // want "compare the complete slice with h\\.Assertions\\.Equal, or with h\\.Assertions\\.ElementsMatch"
}

func TestUnshadowedRepair(t *testing.T) {
	wrapper := struct{ *require.Assertions }{require.New(t)}
	wrapper.NotContains([]logRecord{{}}, logRecord{}) // want "compare the complete slice with wrapper\\.Equal, or with wrapper\\.ElementsMatch"
}

func TestPromotedRepairThroughPrivateField(t *testing.T) {
	var h nopartialrecordassertnegative.WrappedAssertions
	h.NotContains([]logRecord{{}}, logRecord{}) // want "compare the complete slice with h\\.Assertions\\.Equal, or with h\\.Assertions\\.ElementsMatch"
	var opaque nopartialrecordassertnegative.OpaqueAssertions
	opaque.NotContains([]logRecord{{}}, logRecord{}) // want "compare the complete slice with the package-level Testify require\\.Equal, or with the package-level Testify require\\.ElementsMatch"
}

func TestAlternativeCallForms(t *testing.T) {
	records := []logRecord{{}}
	(*require.Assertions).NotContains(require.New(t), records, logRecord{}) // want "compare the complete slice with \\(\\*require\\.Assertions\\)\\.Equal, or with \\(\\*require\\.Assertions\\)\\.ElementsMatch"
	found := require.Contains
	found(t, records, logRecord{}) // want "compare the complete slice with require\\.Equal, or with require\\.ElementsMatch"
	absent := require.New(t).NotContains
	absent(records, logRecord{}) // want "compare the complete slice with require\\.New\\(t\\)\\.Equal, or with require\\.New\\(t\\)\\.ElementsMatch"
	var explicit = (*require.Assertions).NotContains
	explicit(require.New(t), records, logRecord{}) // want "compare the complete slice with \\(\\*require\\.Assertions\\)\\.Equal"
	require.Contains(                              // want "compare the complete slice with require\\.Equal, or with require\\.ElementsMatch.*unpack the arguments"
		tupleArgs(t),
	)
}

func TestShadowedMethodExpression(t *testing.T) {
	h := helper{require.New(t)}
	helper.NotContains(h, []logRecord{{}}, logRecord{}) // want "compare the complete slice with h\\.Assertions\\.Equal, or with h\\.Assertions\\.ElementsMatch"
	helper.NotContains(helperArgs(t))                   // want "compare the complete slice with receiver\\.Assertions\\.Equal, or with receiver\\.Assertions\\.ElementsMatch.*unpack the arguments"
}

func helperArgs(t *testing.T) (helper, []logRecord, logRecord) {
	return helper{require.New(t)}, []logRecord{{}}, logRecord{}
}

func tupleArgs(t *testing.T) (require.TestingT, []logRecord, logRecord) {
	return t, []logRecord{{}}, logRecord{}
}

type recordSlice interface{ ~[]logRecord | ~[]string }

func checkGenericSlice[S ~[]logRecord](t *testing.T, records S) {
	require.Contains(t, records, logRecord{}) // want "compare the complete slice with require\\.Equal, or with require\\.ElementsMatch"
}

func checkConstrainedSlice[S interface {
	recordSlice
	~[]logRecord
}](t *testing.T, records S) {
	require.Contains(t, records, logRecord{}) // want "compare the complete slice with require\\.Equal, or with require\\.ElementsMatch"
}
