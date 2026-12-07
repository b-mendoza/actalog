// Package nodeferfunclit reports deferred calls of function literals.
package nodeferfunclit

import (
	"go/ast"

	"golang.org/x/tools/go/analysis"

	"actalog/lint/internal/wrappedfunclit"
)

const diagnosticMessage = "move this deferred cleanup into a named function and defer a call to it; " +
	"a named function keeps cleanup logic separate from the operation that it follows"

// Analyzer reports defer statements that call a function literal.
var Analyzer = &analysis.Analyzer{
	Name: "nodeferfunclit",
	Doc:  "report defer statements that call a function literal",
	Run:  run,
}

func run(pass *analysis.Pass) (any, error) {
	for _, file := range pass.Files {
		for node := range ast.Preorder(file) {
			if deferStatement, isDefer := node.(*ast.DeferStmt); isDefer && wrappedfunclit.Literal(deferStatement.Call.Fun, pass.TypesInfo) != nil {
				pass.Reportf(deferStatement.Call.Fun.Pos(), diagnosticMessage)
			}
		}
	}

	return nil, nil //nolint:nilnil // An analyzer without ResultType must return a nil result.
}
