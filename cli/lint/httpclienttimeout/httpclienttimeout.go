// Package httpclienttimeout reports production HTTP clients without an overall timeout.
package httpclienttimeout

import (
	"go/ast"
	"go/constant"
	"go/token"
	"go/types"
	"strings"

	"golang.org/x/tools/go/analysis"
	"golang.org/x/tools/go/types/typeutil"
)

const diagnosticMessage = "set a positive Timeout on this http.Client; a missing or nonpositive timeout lets a stalled response keep the request open"

// Analyzer reports http.Client values in non-test files without a positive Timeout.
var Analyzer = &analysis.Analyzer{
	Name: "httpclienttimeout",
	Doc:  "report production http.Client values with missing or constant nonpositive timeouts",
	Run:  run,
}

func run(pass *analysis.Pass) (any, error) {
	for _, file := range pass.Files {
		if strings.HasSuffix(pass.Fset.File(file.FileStart).Name(), "_test.go") {
			continue
		}
		for node := range ast.Preorder(file) {
			switch expression := node.(type) {
			case *ast.CompositeLit:
				reportLiteralWithoutTimeout(pass, expression)
			case *ast.CallExpr:
				reportNewClient(pass, expression)
			case *ast.ValueSpec:
				reportZeroClient(pass, expression)
			}
		}
	}

	return nil, nil //nolint:nilnil // An analyzer without ResultType must return a nil result.
}

func reportLiteralWithoutTimeout(pass *analysis.Pass, literal *ast.CompositeLit) {
	literalType := pass.TypesInfo.TypeOf(literal)
	// An elided literal inside []*http.Client{...} has the pointer type.
	if pointer, isPointer := types.Unalias(literalType).(*types.Pointer); isPointer {
		literalType = pointer.Elem()
	}
	if !isHTTPClient(literalType) || setsTimeout(pass.TypesInfo, literal) {
		return
	}
	pass.Reportf(literal.Pos(), diagnosticMessage)
}

func setsTimeout(typeInfo *types.Info, literal *ast.CompositeLit) bool {
	for _, element := range literal.Elts {
		field, isField := element.(*ast.KeyValueExpr)
		if !isField {
			continue
		}
		key, isKey := field.Key.(*ast.Ident)
		if !isKey || key.Name != "Timeout" {
			continue
		}
		value := typeInfo.Types[field.Value].Value
		return value == nil || constant.Compare(value, token.GTR, constant.MakeInt64(0))
	}
	return false
}

func reportNewClient(pass *analysis.Pass, call *ast.CallExpr) {
	if len(call.Args) != 1 || typeutil.Callee(pass.TypesInfo, call) != types.Universe.Lookup("new") {
		return
	}
	argument := pass.TypesInfo.Types[call.Args[0]]
	if argument.IsType() && isHTTPClient(argument.Type) {
		pass.Reportf(call.Pos(), diagnosticMessage)
	}
}

func reportZeroClient(pass *analysis.Pass, declaration *ast.ValueSpec) {
	if len(declaration.Values) != 0 || !isHTTPClient(pass.TypesInfo.TypeOf(declaration.Type)) {
		return
	}
	for _, name := range declaration.Names {
		if name.Name != "_" {
			pass.Reportf(name.Pos(), diagnosticMessage)
			return
		}
	}
}

func isHTTPClient(valueType types.Type) bool {
	named, isNamed := types.Unalias(valueType).(*types.Named)
	return isNamed && named.Obj().Pkg() != nil &&
		named.Obj().Pkg().Path() == "net/http" && named.Obj().Name() == "Client"
}
