// Package noresponsewriterwrapper reports hand-written HTTP response writer wrappers.
package noresponsewriterwrapper

import (
	"go/types"

	"golang.org/x/tools/go/analysis"

	"actalog/lint/internal/linttype"
)

const diagnosticMessage = "this hand-written http.ResponseWriter wrapper can drop 1xx or final responses, record the wrong status after Flush, and hide optional interfaces; pass httpsnoop.Wrap(w, httpsnoop.Hooks{...}) from github.com/felixge/httpsnoop to the next handler instead; it keeps the optional interfaces; record status and bytes in WriteHeader, Write, ReadFrom, Flush, and FlushError hooks, and treat 101 as a final status, as internal/httpx.RequestLogger does; do not use httpsnoop.CaptureMetrics, because it does not record the status that Flush commits and it ignores a final 101"

// Analyzer reports structs that hold a response writer and declare a Write or WriteHeader method.
var Analyzer = &analysis.Analyzer{
	Name: "noresponsewriterwrapper",
	Doc:  "report hand-written http.ResponseWriter wrappers that can break status, flush accounting, and optional interfaces",
	Run:  run,
}

func run(pass *analysis.Pass) (any, error) {
	if responseWriter := linttype.ResponseWriterInterface(pass.Pkg); responseWriter != nil {
		reportWrappers(pass, responseWriter)
	}
	return nil, nil //nolint:nilnil // An analyzer without ResultType must return a nil result.
}

func reportWrappers(pass *analysis.Pass, responseWriter *types.Interface) {
	for identifier, definition := range pass.TypesInfo.Defs {
		object, ok := definition.(*types.TypeName)
		if !ok || object.IsAlias() {
			continue
		}
		named, ok := object.Type().(*types.Named)
		if ok && declaresWriteMethod(named) && hasResponseWriterField(named, responseWriter) {
			pass.Reportf(identifier.Pos(), diagnosticMessage)
		}
	}
}

func hasResponseWriterField(named *types.Named, responseWriter *types.Interface) bool {
	structure, ok := named.Underlying().(*types.Struct)
	if !ok {
		return false
	}
	for field := range structure.Fields() {
		if isResponseWriterField(field, responseWriter) {
			return true
		}
	}
	return false
}

func isResponseWriterField(field *types.Var, responseWriter *types.Interface) bool {
	fieldType := field.Type()
	if field.Embedded() {
		return types.Implements(fieldType, responseWriter) || types.Implements(types.NewPointer(fieldType), responseWriter)
	}
	named, ok := types.Unalias(fieldType).(*types.Named)
	return ok && named.Obj().Pkg() != nil && named.Obj().Pkg().Path() == "net/http" && named.Obj().Name() == "ResponseWriter"
}

func declaresWriteMethod(named *types.Named) bool {
	for method := range named.Methods() {
		if method.Name() == "Write" || method.Name() == "WriteHeader" {
			return true
		}
	}
	return false
}
