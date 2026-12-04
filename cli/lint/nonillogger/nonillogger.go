// Package nonillogger reports nil checks on *slog.Logger values.
package nonillogger

import (
	"go/ast"
	"go/token"
	"go/types"

	"golang.org/x/tools/go/analysis"

	"actalog/lint/internal/linttype"
)

const diagnosticMessage = "remove this nil check and require a non-nil *slog.Logger from the caller; " +
	"a nil-logger fallback hides a missing dependency"

// Analyzer reports comparisons of a *slog.Logger value with nil.
var Analyzer = &analysis.Analyzer{
	Name: "nonillogger",
	Doc:  "report comparisons of a *slog.Logger value with nil",
	Run:  run,
}

func run(pass *analysis.Pass) (any, error) {
	for _, file := range pass.Files {
		for node := range ast.Preorder(file) {
			if comparison, isBinary := node.(*ast.BinaryExpr); isBinary {
				reportNilLoggerCheck(pass, comparison)
			}
		}
	}

	return nil, nil //nolint:nilnil // An analyzer without ResultType must return a nil result.
}

func reportNilLoggerCheck(pass *analysis.Pass, comparison *ast.BinaryExpr) {
	if comparison.Op != token.EQL && comparison.Op != token.NEQ {
		return
	}
	if comparesLoggerWithNil(pass.TypesInfo, comparison.X, comparison.Y) ||
		comparesLoggerWithNil(pass.TypesInfo, comparison.Y, comparison.X) {
		pass.Reportf(comparison.Pos(), diagnosticMessage)
	}
}

func comparesLoggerWithNil(typeInfo *types.Info, operand ast.Expr, other ast.Expr) bool {
	if !isNilPointerExpression(typeInfo, other) {
		return false
	}
	return linttype.IsNamed(linttype.PointerElem(typeInfo.TypeOf(operand)), "log/slog", "Logger")
}

func isNilPointerExpression(typeInfo *types.Info, expression ast.Expr) bool {
	expression = ast.Unparen(expression)
	if typeInfo.Types[expression].IsNil() {
		return true
	}
	conversion, ok := expression.(*ast.CallExpr)
	if !ok || len(conversion.Args) != 1 || !typeInfo.Types[conversion.Fun].IsType() {
		return false
	}
	// An interface conversion can box a typed nil into a non-nil value.
	return isPointerType(typeInfo.TypeOf(conversion)) && isNilPointerExpression(typeInfo, conversion.Args[0])
}

func isPointerType(valueType types.Type) bool {
	return valueType != nil && (valueType.Underlying() == types.Typ[types.UnsafePointer] || linttype.PointerElem(valueType) != nil)
}
