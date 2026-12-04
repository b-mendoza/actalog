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
	"a membership check on a %s of records misses an extra record, such as a false success log%s"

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

// The intersection of two distinct concrete types has no members. An empty
// type set satisfies every constraint; it does not have a collection shape.
var emptyTypeSet = types.NewInterfaceType(nil, []types.Type{types.Typ[types.Int], types.Typ[types.String]}).Complete()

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

func isMembershipCheck(function *types.Func) bool {
	return function != nil && function.Pkg() != nil && checkedPackages[function.Pkg().Path()] && membershipChecks[function.Name()]
}

func reportMembershipCheck(pass *analysis.Pass, call *ast.CallExpr) {
	function, _ := typeutil.Callee(pass.TypesInfo, call).(*types.Func)
	if !isMembershipCheck(function) {
		return
	}
	// Package functions take the test value first. Assertions methods do not.
	containerIndex := 1
	if selection := methodSelection(pass.TypesInfo, ast.Unparen(call.Fun)); selection != nil && selection.Kind() == types.MethodVal {
		containerIndex = 0
	}
	container := argumentType(pass.TypesInfo, call, containerIndex)
	if collection := recordCollection(container); collection != "" {
		reportPartialCheck(pass, call, function.Name(), collection)
	}
}

func methodSelection(info *types.Info, callee ast.Expr) *types.Selection {
	if selector, isSelector := callee.(*ast.SelectorExpr); isSelector {
		return info.Selections[selector]
	}
	return nil
}

func argumentType(info *types.Info, call *ast.CallExpr, index int) types.Type {
	if tuple := argumentTuple(info, call); tuple != nil && index < tuple.Len() {
		return tuple.At(index).Type()
	}
	if index < len(call.Args) {
		return info.TypeOf(call.Args[index])
	}
	return nil
}

func argumentTuple(info *types.Info, call *ast.CallExpr) *types.Tuple {
	if len(call.Args) != 1 {
		return nil
	}
	tuple, _ := info.TypeOf(call.Args[0]).(*types.Tuple)
	return tuple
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
	note := ""
	if argumentTuple(pass.TypesInfo, call) != nil {
		note += "; unpack the arguments before the comparison"
	}
	pass.Reportf(call.Pos(), diagnosticFormat, collection, qualifier+"Equal"+formatSuffix, qualifier+"ElementsMatch"+formatSuffix, collection, note)
}

func recordCollection(containerType types.Type) string {
	switch container := collectionShape(containerType).(type) {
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

func collectionShape(container types.Type) types.Type {
	if container == nil {
		return nil
	}
	parameter, isParameter := container.(*types.TypeParam)
	if !isParameter {
		return container.Underlying()
	}
	if types.Satisfies(parameter, emptyTypeSet) {
		return nil
	}
	return constrainedCollection(parameter, parameter.Constraint())
}

func constrainedCollection(parameter *types.TypeParam, constraint types.Type) types.Type {
	switch shape := constraint.Underlying().(type) {
	case *types.Interface:
		return interfaceCollection(parameter, shape)
	case *types.Union:
		return unionCollection(parameter, shape)
	case *types.Slice, *types.Array:
		// Check the full constraint against ~shape. Looking at one term alone
		// would miss the effect of unions and intersecting constraints.
		term := types.NewUnion([]*types.Term{types.NewTerm(true, shape)})
		if types.Satisfies(parameter, types.NewInterfaceType(nil, []types.Type{term}).Complete()) {
			return shape
		}
	}
	return nil
}

func interfaceCollection(parameter *types.TypeParam, constraint *types.Interface) types.Type {
	for embedded := range constraint.EmbeddedTypes() {
		if core := constrainedCollection(parameter, embedded); core != nil {
			return core
		}
	}
	return nil
}

func unionCollection(parameter *types.TypeParam, union *types.Union) types.Type {
	for term := range union.Terms() {
		if core := constrainedCollection(parameter, term.Type()); core != nil {
			return core
		}
	}
	return nil
}
