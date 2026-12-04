// Package nohiddentestsignal reports calls that hide test failures.
package nohiddentestsignal

import (
	"go/ast"
	"go/token"
	"go/types"
	"strings"

	"golang.org/x/tools/go/analysis"
	"golang.org/x/tools/go/analysis/passes/inspect"
	"golang.org/x/tools/go/ast/edge"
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
	for file := range files.Root().Preorder((*ast.File)(nil)) {
		if strings.HasSuffix(pass.Fset.File(file.Node().Pos()).Name(), "_test.go") {
			checkTestFile(pass, file)
		}
	}

	return nil, nil //nolint:nilnil // An analyzer without ResultType must return a nil result.
}

// Check each use rather than only calls so a local function value cannot hide a skip or sleep.
func checkTestFile(pass *analysis.Pass, file inspector.Cursor) {
	for cursor := range file.Preorder((*ast.Ident)(nil)) {
		identifier, _ := cursor.Node().(*ast.Ident)
		function, _ := pass.TypesInfo.Uses[identifier].(*types.Func)
		if function == nil || function.Pkg() == nil {
			continue
		}
		if cursor.ParentEdgeKind() == edge.SelectorExpr_Sel {
			cursor = cursor.Parent()
		}
		reportForbiddenFunction(pass, cursor, function)
	}
}

func reportForbiddenFunction(pass *analysis.Pass, cursor inspector.Cursor, function *types.Func) {
	switch function.Pkg().Path() + "." + function.Name() {
	case "testing.Skip", "testing.Skipf", "testing.SkipNow":
		for literal := range cursor.Enclosing((*ast.FuncLit)(nil)) {
			if inFuzzTarget(pass.TypesInfo, literal) {
				return
			}
		}
		pass.Reportf(cursor.Node().Pos(), "remove t.%s; skipping hides a missing test prerequisite, so make the prerequisite explicit and fail when it is missing", function.Name())
	case "time.Sleep":
		pass.Reportf(cursor.Node().Pos(), "replace time.Sleep with synchronization on the condition that the test needs; sleeps make the test depend on scheduler and machine speed")
	}
}

func inFuzzTarget(typeInfo *types.Info, literal inspector.Cursor) bool {
	argument := literal.UnparenEnclosing()
	kind, index := argument.ParentEdge()
	if kind != edge.CallExpr_Args {
		return false
	}
	call, _ := argument.Parent().Node().(*ast.CallExpr)
	// The callback is last, whether the receiver is bound or passed first.
	return index == len(call.Args)-1 && callsFuzz(typeInfo, argument.Parent(), call)
}

func callsFuzz(typeInfo *types.Info, cursor inspector.Cursor, call *ast.CallExpr) bool {
	callee := typeutil.Callee(typeInfo, call)
	if variable, ok := callee.(*types.Var); ok {
		return isStableFuzzAlias(typeInfo, cursor, variable)
	}
	return isFuzzMethod(callee)
}

func isFuzzMethod(callee types.Object) bool {
	function, ok := callee.(*types.Func)
	return ok && function.FullName() == "(*testing.F).Fuzz"
}

func isStableFuzzAlias(typeInfo *types.Info, call inspector.Cursor, variable *types.Var) bool {
	if variable.Kind() != types.LocalVar {
		return false
	}
	for function := range call.Enclosing((*ast.FuncDecl)(nil), (*ast.FuncLit)(nil)) {
		return hasStableFuzzBinding(typeInfo, function, variable)
	}
	return false
}

// Restrict alias resolution to a short declaration in this function. A write or
// taking the address can make the callback run outside fuzzing.
func hasStableFuzzBinding(typeInfo *types.Info, function inspector.Cursor, variable *types.Var) bool {
	bound := false
	for use := range function.Preorder((*ast.Ident)(nil)) {
		identifier, _ := use.Node().(*ast.Ident)
		if typeInfo.Uses[identifier] == variable && canChangeBinding(use.UnparenEnclosing()) {
			return false
		}
		if typeInfo.Defs[identifier] == variable {
			bound = bindsFuzzMethod(typeInfo, use)
		}
	}
	return bound
}

func canChangeBinding(use inspector.Cursor) bool {
	switch parent := use.Parent().Node().(type) {
	case *ast.AssignStmt:
		return use.ParentEdgeKind() == edge.AssignStmt_Lhs
	case *ast.RangeStmt:
		return parent.Key == use.Node() || parent.Value == use.Node()
	case *ast.UnaryExpr:
		return parent.Op == token.AND
	default:
		return false
	}
}

func bindsFuzzMethod(typeInfo *types.Info, name inspector.Cursor) bool {
	kind, index := name.ParentEdge()
	if kind != edge.AssignStmt_Lhs {
		return false
	}
	assignment, _ := name.Parent().Node().(*ast.AssignStmt)
	if assignment.Tok != token.DEFINE || index >= len(assignment.Rhs) {
		return false
	}
	selector, _ := ast.Unparen(assignment.Rhs[index]).(*ast.SelectorExpr)
	selection := typeInfo.Selections[selector]
	return selection != nil && selection.Kind() == types.MethodVal && isFuzzMethod(selection.Obj())
}
