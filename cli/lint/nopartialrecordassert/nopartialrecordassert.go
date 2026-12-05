// Package nopartialrecordassert reports partial membership checks on slices and arrays of records in tests.
package nopartialrecordassert

import (
	"go/ast"
	"go/printer"
	"go/types"
	"slices"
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

// Corpus measurements support checking only direct calls with explicit arguments.
// The rule skips method expressions, local aliases, tuple arguments, and generic collections.
func run(pass *analysis.Pass) (any, error) {
	for _, file := range pass.Files {
		if !strings.HasSuffix(pass.Fset.File(file.FileStart).Name(), "_test.go") {
			continue
		}
		checkFile(pass, file)
	}

	return nil, nil //nolint:nilnil // An analyzer without ResultType must return a nil result.
}

func checkFile(pass *analysis.Pass, file *ast.File) {
	for node := range ast.Preorder(file) {
		if call, isCall := node.(*ast.CallExpr); isCall {
			reportMembershipCheck(pass, call)
		}
	}
}

func isMembershipCheck(function *types.Func) bool {
	return function != nil && function.Pkg() != nil && checkedPackages[function.Pkg().Path()] && membershipChecks[function.Name()]
}

func reportMembershipCheck(pass *analysis.Pass, call *ast.CallExpr) {
	function, _ := typeutil.Callee(pass.TypesInfo, call).(*types.Func)
	if !isMembershipCheck(function) {
		return
	}
	callee := ast.Unparen(call.Fun)
	containerIndex := 1
	if selection := methodSelection(pass.TypesInfo, callee); selection != nil {
		if selection.Kind() != types.MethodVal {
			return
		}
		containerIndex = 0
	}
	if containerIndex >= len(call.Args) {
		return
	}
	if collection := recordCollection(pass.TypesInfo.TypeOf(call.Args[containerIndex])); collection != "" {
		reportPartialCheck(pass, call, function.Name(), collection)
	}
}

func methodSelection(info *types.Info, callee ast.Expr) *types.Selection {
	if selector, isSelector := callee.(*ast.SelectorExpr); isSelector {
		return info.Selections[selector]
	}
	return nil
}

func reportPartialCheck(pass *analysis.Pass, call *ast.CallExpr, name string, collection string) {
	methods := [2]string{"Equal", "ElementsMatch"}
	if strings.HasSuffix(name, "f") {
		methods = [2]string{"Equalf", "ElementsMatchf"}
	}
	qualifier := repairQualifier(pass, ast.Unparen(call.Fun), methods)
	pass.Reportf(call.Pos(), diagnosticFormat, collection, qualifier+methods[0], qualifier+methods[1], collection)
}

func repairQualifier(pass *analysis.Pass, callee ast.Expr, methods [2]string) string {
	// Keep assert or require as written. Switching to require could stop a
	// goroutine that does not own the test.
	selector, isSelector := callee.(*ast.SelectorExpr)
	if !isSelector {
		return ""
	}
	selection := pass.TypesInfo.Selections[selector]
	if selection == nil || resolvesRepairs(pass.TypesInfo, selector, methods) {
		return expressionText(pass, selector.X) + "."
	}
	path, accessible := embeddedPath(selection, pass.Pkg)
	if !accessible {
		return "the package-level Testify " + selection.Obj().Pkg().Name() + "."
	}
	return expressionText(pass, selector.X) + path
}

func expressionText(pass *analysis.Pass, expr ast.Expr) string {
	var text strings.Builder
	// A strings.Builder never returns a write error.
	if err := printer.Fprint(&text, pass.Fset, expr); err != nil {
		return ""
	}
	return text.String()
}

func resolvesRepairs(info *types.Info, selector *ast.SelectorExpr, methods [2]string) bool {
	selection := info.Selections[selector]
	function, isFunction := selection.Obj().(*types.Func)
	if !isFunction {
		return false
	}
	for _, name := range methods {
		want, _, _ := types.LookupFieldOrMethod(function.Signature().Recv().Type(), false, function.Pkg(), name)
		got, _, _ := types.LookupFieldOrMethod(selection.Recv(), info.Types[selector.X].Addressable(), function.Pkg(), name)
		if got == nil || got != want {
			return false
		}
	}
	return true
}

func embeddedPath(selection *types.Selection, pkg *types.Package) (string, bool) {
	receiver := selection.Recv()
	visibleReceiver := receiver
	var path strings.Builder
	path.WriteByte('.')
	indices := selection.Index()
	fields := indices[:len(indices)-1]
	visibleDepth := 0
	for i, index := range fields {
		field := embeddedField(receiver, index)
		receiver = field.Type()
		// An exported field can be promoted through an inaccessible field.
		// Use it only when it resolves through the original selection path.
		found, steps, _ := types.LookupFieldOrMethod(visibleReceiver, false, pkg, field.Name())
		if found == field && slices.Equal(steps, fields[visibleDepth:i+1]) {
			path.WriteString(field.Name())
			path.WriteByte('.')
			visibleReceiver = receiver
			visibleDepth = i + 1
		}
	}
	return path.String(), visibleDepth == len(fields)
}

func embeddedField(receiver types.Type, index int) *types.Var {
	underlying := receiver.Underlying()
	if pointer, isPointer := underlying.(*types.Pointer); isPointer {
		underlying = pointer.Elem().Underlying()
	}
	// Each nonfinal selection index names an embedded struct field.
	return underlying.(*types.Struct).Field(index) //nolint:forcetypeassert // The selection guarantees a struct here.
}

func recordCollection(containerType types.Type) string {
	if containerType == nil {
		return ""
	}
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
