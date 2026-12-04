// Package nopartialrecordassert reports partial membership checks on slices and arrays of records in tests.
package nopartialrecordassert

import (
	"go/ast"
	"go/printer"
	"go/types"
	"strings"

	"golang.org/x/tools/go/analysis"
	"golang.org/x/tools/go/types/typeutil"
)

const diagnosticFormat = "compare the complete %s with %s, or with %s when its order is not deterministic; " +
	"a membership check on a %s of records misses an extra record, such as a false success log"

var checkedPackages = map[string]bool{
	"github.com/stretchr/testify/assert":  true,
	"github.com/stretchr/testify/require": true,
}

var membershipChecks = map[string]bool{
	"Contains":     true,
	"Containsf":    true,
	"NotContains":  true,
	"NotContainsf": true,
}

// Analyzer reports testify Contains and NotContains checks on slices or arrays of structs in Go test files.
var Analyzer = &analysis.Analyzer{
	Name: "nopartialrecordassert",
	Doc:  "report testify Contains and NotContains checks on slices or arrays of structs in Go test files",
	Run:  run,
}

func run(pass *analysis.Pass) (any, error) {
	for _, file := range pass.Files {
		if !strings.HasSuffix(pass.Fset.File(file.FileStart).Name(), "_test.go") {
			continue
		}
		for node := range ast.Preorder(file) {
			if call, isCall := node.(*ast.CallExpr); isCall {
				reportMembershipCheck(pass, call)
			}
		}
	}

	return nil, nil //nolint:nilnil // An analyzer without ResultType must return a nil result.
}

func reportMembershipCheck(pass *analysis.Pass, call *ast.CallExpr) {
	function, isFunction := typeutil.Callee(pass.TypesInfo, call).(*types.Func)
	if !isFunction || function.Pkg() == nil || !checkedPackages[function.Pkg().Path()] || !membershipChecks[function.Name()] {
		return
	}
	// Package functions take the test value first. Assertions methods do not.
	containerIndex := 1
	if function.Signature().Recv() != nil {
		containerIndex = 0
	}
	if containerIndex >= len(call.Args) {
		return
	}
	if collection := recordCollection(pass.TypesInfo.TypeOf(call.Args[containerIndex])); collection != "" {
		reportPartialCheck(pass, call, function.Name(), collection)
	}
}

func reportPartialCheck(pass *analysis.Pass, call *ast.CallExpr, functionName string, collection string) {
	// The repair keeps the reported call's package or receiver because
	// testifylint go-require rejects require outside the test goroutine.
	qualifier := ""
	if selector, isSelector := ast.Unparen(call.Fun).(*ast.SelectorExpr); isSelector {
		var receiver strings.Builder
		if err := printer.Fprint(&receiver, pass.Fset, selector.X); err != nil {
			pass.Reportf(call.Pos(), "cannot render assertion receiver: %v", err)
			return
		}
		qualifier = receiver.String() + "."
	}
	formatSuffix := ""
	if strings.HasSuffix(functionName, "f") {
		formatSuffix = "f"
	}
	pass.Reportf(call.Pos(), diagnosticFormat, collection, qualifier+"Equal"+formatSuffix, qualifier+"ElementsMatch"+formatSuffix, collection)
}

func recordCollection(containerType types.Type) string {
	switch container := containerType.Underlying().(type) {
	case *types.Slice:
		if isRecord(container.Elem()) {
			return "slice"
		}
	case *types.Array:
		if isRecord(container.Elem()) {
			return "array"
		}
	}
	return ""
}

func isRecord(element types.Type) bool {
	if pointer, isPointer := element.Underlying().(*types.Pointer); isPointer {
		element = pointer.Elem()
	}
	_, isStruct := element.Underlying().(*types.Struct)
	return isStruct
}
