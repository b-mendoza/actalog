// Package notestpackagevar reports test code that writes package variables.
package notestpackagevar

import (
	"go/ast"
	"go/token"
	"go/types"
	"strings"

	"golang.org/x/tools/go/analysis"
)

const diagnosticMessage = "pass this test dependency as an argument or set a field on the test instance; " +
	"writing a package variable changes the dependency for every test and request that runs at the same time"

// Analyzer reports writes to package-level variables of the same package in Go test files.
var Analyzer = &analysis.Analyzer{
	Name: "notestpackagevar",
	Doc:  "report writes to same-package package-level variables in Go test files",
	Run:  run,
}

func run(pass *analysis.Pass) (any, error) {
	for _, file := range pass.Files {
		if !strings.HasSuffix(pass.Fset.File(file.FileStart).Name(), "_test.go") {
			continue
		}
		for node := range ast.Preorder(file) {
			switch node := node.(type) {
			case *ast.AssignStmt:
				reportAssignment(pass, node)
			case *ast.IncDecStmt:
				reportPackageVariableWrite(pass, node.X)
			case *ast.RangeStmt:
				reportRangeAssignment(pass, node)
			case *ast.CallExpr:
				reportBuiltinWrite(pass, node)
			}
		}
	}

	return nil, nil //nolint:nilnil // An analyzer without ResultType must return a nil result.
}

func reportAssignment(pass *analysis.Pass, assignment *ast.AssignStmt) {
	if assignment.Tok == token.DEFINE {
		return
	}
	for _, target := range assignment.Lhs {
		reportPackageVariableWrite(pass, target)
	}
}

func reportRangeAssignment(pass *analysis.Pass, statement *ast.RangeStmt) {
	if statement.Tok != token.ASSIGN {
		return
	}
	reportPackageVariableWrite(pass, statement.Key)
	reportPackageVariableWrite(pass, statement.Value)
}

func reportBuiltinWrite(pass *analysis.Pass, call *ast.CallExpr) {
	identifier, ok := ast.Unparen(call.Fun).(*ast.Ident)
	if !ok || len(call.Args) == 0 {
		return
	}
	builtin, ok := pass.TypesInfo.Uses[identifier].(*types.Builtin)
	if !ok {
		return
	}
	switch builtin.Name() {
	case "delete", "clear", "copy":
		reportPackageVariableWrite(pass, call.Args[0])
	}
}

func reportPackageVariableWrite(pass *analysis.Pass, target ast.Expr) {
	variable, isVariable := pass.TypesInfo.Uses[rootIdentifier(pass.TypesInfo, target)].(*types.Var)
	if isVariable && variable.Parent() == pass.Pkg.Scope() {
		pass.Reportf(target.Pos(), diagnosticMessage)
	}
}

// rootIdentifier returns the variable that a write changes: value for value.field[index].
func rootIdentifier(typeInfo *types.Info, target ast.Expr) *ast.Ident {
	for {
		switch expression := ast.Unparen(target).(type) {
		case *ast.Ident:
			return expression
		case nil:
			return nil
		default:
			target = writeReceiver(typeInfo, expression)
		}
	}
}

func writeReceiver(typeInfo *types.Info, target ast.Expr) ast.Expr {
	switch expression := target.(type) {
	case *ast.SelectorExpr:
		return selectorReceiver(typeInfo, expression)
	case *ast.IndexExpr:
		return expression.X
	case *ast.SliceExpr:
		return expression.X
	case *ast.StarExpr:
		return expression.X
	case *ast.CallExpr:
		return storageConversionOperand(typeInfo, expression)
	default:
		return nil
	}
}

func storageConversionOperand(typeInfo *types.Info, call *ast.CallExpr) ast.Expr {
	if !typeInfo.Types[call.Fun].IsType() {
		return nil
	}
	operand := call.Args[0]
	if hasReferenceStorage(typeInfo.TypeOf(operand)) && hasReferenceStorage(typeInfo.TypeOf(call)) {
		return operand
	}
	return nil
}

func hasReferenceStorage(valueType types.Type) bool {
	switch valueType.Underlying().(type) {
	case *types.Slice, *types.Map, *types.Pointer:
		return true
	default:
		return false
	}
}

func selectorReceiver(typeInfo *types.Info, selector *ast.SelectorExpr) ast.Expr {
	if _, isSelection := typeInfo.Selections[selector]; isSelection {
		return selector.X
	}
	return nil
}
