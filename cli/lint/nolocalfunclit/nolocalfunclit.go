// Package nolocalfunclit reports function literals stored in plain variables.
package nolocalfunclit

import (
	"go/ast"

	"golang.org/x/tools/go/analysis"

	"actalog/lint/internal/wrappedfunclit"
)

const diagnosticMessage = "write this function literal inline at its call or struct field, or declare a named function; " +
	"a function stored in a variable moves its captured values away from their use"

// Analyzer reports function literals that are bound to a plain variable name.
var Analyzer = &analysis.Analyzer{
	Name: "nolocalfunclit",
	Doc:  "report function literals bound to a plain variable name",
	Run:  run,
}

func run(pass *analysis.Pass) (any, error) {
	for _, file := range pass.Files {
		for node := range ast.Preorder(file) {
			switch statement := node.(type) {
			case *ast.AssignStmt:
				reportBoundLiterals(pass, statement.Lhs, statement.Rhs)
			case *ast.ValueSpec:
				reportBoundLiterals(pass, statement.Names, statement.Values)
			}
		}
	}

	return nil, nil //nolint:nilnil // An analyzer without ResultType must return a nil result.
}

func reportBoundLiterals[T ast.Expr](pass *analysis.Pass, targets []T, values []ast.Expr) {
	if len(targets) != len(values) {
		return
	}
	for index, value := range values {
		if wrappedfunclit.Literal(value, pass.TypesInfo) == nil {
			continue
		}
		if name, isName := ast.Unparen(targets[index]).(*ast.Ident); isName && name.Name != "_" {
			pass.Reportf(value.Pos(), diagnosticMessage)
		}
	}
}
