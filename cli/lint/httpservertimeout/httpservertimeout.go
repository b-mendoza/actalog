// Package httpservertimeout reports HTTP servers without bounded network waits.
package httpservertimeout

import (
	"go/ast"
	"go/constant"
	"go/token"
	"go/types"

	"golang.org/x/tools/go/analysis"
)

// Analyzer requires all four network timeouts on http.Server literals.
// Gosec G112 checks only ReadHeaderTimeout, not body reads, response writes, or idle connections.
var Analyzer = &analysis.Analyzer{
	Name: "httpservertimeout",
	Doc:  "require positive http.Server network timeouts; gosec G112 covers only ReadHeaderTimeout",
	Run:  run,
}

func run(pass *analysis.Pass) (any, error) {
	for _, file := range pass.Files {
		for node := range ast.Preorder(file) {
			literal, ok := node.(*ast.CompositeLit)
			if ok && isHTTPServer(pass.TypesInfo.TypeOf(literal)) {
				checkTimeouts(pass, literal)
			}
		}
	}
	return nil, nil //nolint:nilnil // An analyzer without ResultType must return a nil result.
}

func isHTTPServer(valueType types.Type) bool {
	if pointer, ok := types.Unalias(valueType).(*types.Pointer); ok {
		valueType = pointer.Elem()
	}
	named, ok := types.Unalias(valueType).(*types.Named)
	return ok && named.Obj().Pkg() != nil && named.Obj().Pkg().Path() == "net/http" && named.Obj().Name() == "Server"
}

func checkTimeouts(pass *analysis.Pass, literal *ast.CompositeLit) {
	for _, timeout := range []struct {
		field   string
		failure string
	}{
		{"ReadHeaderTimeout", "slow request headers can keep a connection open"},
		{"ReadTimeout", "a slow request body can keep a connection and goroutine blocked, including during body drain"},
		{"WriteTimeout", "a slow response reader can keep a connection and goroutine blocked"},
		{"IdleTimeout", "idle keep-alive connections can hold server capacity"},
	} {
		position, positive := timeoutValue(pass.TypesInfo, literal, timeout.field)
		if positive {
			continue
		}
		message := "http.Server " + timeout.field + " is missing or nonpositive; " + timeout.failure + "; set " + timeout.field + " to a positive duration"
		if timeout.field == "WriteTimeout" {
			message += "; for handlers that must stream longer, use http.ResponseController.SetWriteDeadline to extend the write deadline"
		}
		pass.Reportf(position, "%s", message)
	}
}

func timeoutValue(info *types.Info, literal *ast.CompositeLit, name string) (token.Pos, bool) {
	for _, element := range literal.Elts {
		field, ok := element.(*ast.KeyValueExpr)
		if !ok {
			continue
		}
		key, ok := field.Key.(*ast.Ident)
		if !ok || key.Name != name {
			continue
		}
		value := info.Types[field.Value].Value
		return field.Pos(), value == nil || constant.Compare(value, token.GTR, constant.MakeInt64(0))
	}
	return literal.Pos(), false
}
