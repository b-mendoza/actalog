// Package noresponsewriterwrapper reports hand-written HTTP response writer wrappers.
package noresponsewriterwrapper

import (
	"go/ast"
	"go/types"

	"golang.org/x/tools/go/analysis"
)

const diagnosticMessage = "this hand-written http.ResponseWriter wrapper can drop 1xx or final responses, record the wrong status after Flush, and hide optional interfaces; pass httpsnoop.Wrap(w, httpsnoop.Hooks{...}) from github.com/felixge/httpsnoop to the next handler instead; it keeps the optional interfaces; record status and bytes in WriteHeader, Write, ReadFrom, Flush, and FlushError hooks, and treat 101 as a final status, as internal/httpx.RequestLogger does; do not use httpsnoop.CaptureMetrics, because it does not record the status that Flush commits and it ignores a final 101"

// Analyzer reports structs with an http.ResponseWriter field and a declared Write or WriteHeader method.
var Analyzer = &analysis.Analyzer{
	Name: "noresponsewriterwrapper",
	Doc:  "report hand-written http.ResponseWriter wrappers that can break status, flush accounting, and optional interfaces",
	Run:  run,
}

func run(pass *analysis.Pass) (any, error) {
	for _, file := range pass.Files {
		for node := range ast.Preorder(file) {
			if declaration, ok := node.(*ast.TypeSpec); ok {
				checkDeclaration(pass, declaration)
			}
		}
	}
	return nil, nil //nolint:nilnil // An analyzer without ResultType must return a nil result.
}

func checkDeclaration(pass *analysis.Pass, declaration *ast.TypeSpec) {
	object, ok := pass.TypesInfo.Defs[declaration.Name].(*types.TypeName)
	if !ok || object.IsAlias() {
		return
	}
	named, ok := object.Type().(*types.Named)
	if ok && hasResponseWriterField(named) && declaresWriteMethod(named) {
		pass.Reportf(declaration.Pos(), diagnosticMessage)
	}
}

func hasResponseWriterField(named *types.Named) bool {
	structure, ok := named.Underlying().(*types.Struct)
	if !ok {
		return false
	}
	for field := range structure.Fields() {
		fieldType, ok := types.Unalias(field.Type()).(*types.Named)
		if ok && fieldType.Obj().Pkg() != nil && fieldType.Obj().Pkg().Path() == "net/http" && fieldType.Obj().Name() == "ResponseWriter" {
			return true
		}
	}
	return false
}

func declaresWriteMethod(named *types.Named) bool {
	for method := range named.Methods() {
		if method.Name() == "Write" || method.Name() == "WriteHeader" {
			return true
		}
	}
	return false
}
