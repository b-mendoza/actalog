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

// Corpus measurements support skipping singleton type constraints and conversions of nil.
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
	if !typeInfo.Types[ast.Unparen(other)].IsNil() {
		return false
	}
	valueType := typeInfo.TypeOf(operand)
	if valueType == nil {
		return false
	}
	pointer, ok := valueType.Underlying().(*types.Pointer)
	return ok && linttype.IsNamed(pointer.Elem(), "log/slog", "Logger")
}
