// Package nohiddentestsignal reports calls that hide test failures.
package nohiddentestsignal

import (
	"go/ast"
	"go/types"
	"strings"

	"golang.org/x/tools/go/analysis"
	"golang.org/x/tools/go/analysis/passes/inspect"
	"golang.org/x/tools/go/ast/inspector"
	"golang.org/x/tools/go/types/typeutil"
)

// Analyzer reports test skips outside fuzz targets and sleeps in Go test files.
var Analyzer = &analysis.Analyzer{
	Name:     "nohiddentestsignal",
	Doc:      "report test skips outside fuzz targets and sleeps in Go test files, including function values",
	Requires: []*analysis.Analyzer{inspect.Analyzer},
	Run:      run,
}

func run(pass *analysis.Pass) (any, error) {
	files, _ := pass.ResultOf[inspect.Analyzer].(*inspector.Inspector)
	for cursor := range files.Root().Preorder((*ast.SelectorExpr)(nil)) {
		selector, _ := cursor.Node().(*ast.SelectorExpr)
		if !strings.HasSuffix(pass.Fset.File(selector.Pos()).Name(), "_test.go") {
			continue
		}
		function, _ := pass.TypesInfo.ObjectOf(selector.Sel).(*types.Func)
		if function == nil || function.Pkg() == nil {
			continue
		}
		reportForbiddenFunction(pass, cursor, function)
	}

	return nil, nil //nolint:nilnil // An analyzer without ResultType must return a nil result.
}

// Check the resolved selector rather than only calls so a local function value
// cannot hide a skip or sleep. This also covers calls wrapped in parentheses.
func reportForbiddenFunction(pass *analysis.Pass, cursor inspector.Cursor, function *types.Func) {
	switch function.Pkg().Path() + "." + function.Name() {
	case "testing.Skip", "testing.Skipf", "testing.SkipNow":
		if !inFuzzTarget(pass.TypesInfo, cursor) {
			pass.Reportf(cursor.Node().Pos(), "remove t.%s; skipping hides a missing test prerequisite, so make the prerequisite explicit and fail when it is missing", function.Name())
		}
	case "time.Sleep":
		pass.Reportf(cursor.Node().Pos(), "replace time.Sleep with synchronization on the condition that the test needs; sleeps make the test depend on scheduler and machine speed")
	}
}

func inFuzzTarget(typeInfo *types.Info, cursor inspector.Cursor) bool {
	for parent := cursor.Parent(); parent.Node() != nil; parent = parent.Parent() {
		if isFuzzTarget(typeInfo, parent) {
			return true
		}
	}
	return false
}

func isFuzzTarget(typeInfo *types.Info, cursor inspector.Cursor) bool {
	literal, isLiteral := cursor.Node().(*ast.FuncLit)
	if !isLiteral {
		return false
	}
	argument := cursor.Parent()
	for {
		if _, isParenthesized := argument.Node().(*ast.ParenExpr); !isParenthesized {
			break
		}
		argument = argument.Parent()
	}
	call, isCall := argument.Node().(*ast.CallExpr)
	if !isCall || len(call.Args) != 1 || ast.Unparen(call.Args[0]) != literal {
		return false
	}
	return callsFuzz(typeInfo, call)
}

func callsFuzz(typeInfo *types.Info, call *ast.CallExpr) bool {
	function, isFunction := typeutil.Callee(typeInfo, call).(*types.Func)
	return isFunction && function.Pkg() != nil && function.Pkg().Path() == "testing" && function.Name() == "Fuzz"
}
