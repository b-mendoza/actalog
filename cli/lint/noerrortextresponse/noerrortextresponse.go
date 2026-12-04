// Package noerrortextresponse reports error text written to HTTP responses.
package noerrortextresponse

import (
	"go/ast"
	"go/types"

	"golang.org/x/tools/go/analysis"
)

const diagnosticMessage = "send a fixed public message instead of this error text; " +
	"parser and provider error text can contain private URLs and storage keys"

// Analyzer reports Error() calls in the arguments of a call that writes an HTTP response.
var Analyzer = &analysis.Analyzer{
	Name: "noerrortextresponse",
	Doc:  "report Error() calls in the arguments of a call that takes or acts on an http.ResponseWriter",
	Run:  run,
}

func run(pass *analysis.Pass) (any, error) {
	errorType, _ := types.Universe.Lookup("error").Type().Underlying().(*types.Interface)
	for _, file := range pass.Files {
		checkFile(pass, file, errorType)
	}
	return nil, nil //nolint:nilnil // An analyzer without ResultType must return a nil result.
}

func checkFile(pass *analysis.Pass, file *ast.File, errorType *types.Interface) {
	for node := range ast.Preorder(file) {
		if call, isCall := node.(*ast.CallExpr); isCall && writesResponse(pass.TypesInfo, call) {
			reportErrorTextArguments(pass, errorType, call)
		}
	}
}

func writesResponse(info *types.Info, call *ast.CallExpr) bool {
	callee := info.Types[call.Fun]
	if !callee.IsValue() {
		return false
	}
	return hasWriterReceiver(methodSelection(info, call.Fun)) ||
		takesResponseWriter(info, call, callee.Type)
}

func hasWriterReceiver(selection *types.Selection) bool {
	if selection == nil {
		return false
	}
	receiver := selection.Recv()
	return isResponseWriter(receiver)
}

func takesResponseWriter(info *types.Info, call *ast.CallExpr, calleeType types.Type) bool {
	signature, callable := calleeType.Underlying().(*types.Signature)
	if !callable {
		return false
	}
	fixedParams := signature.Params().Len()
	if signature.Variadic() {
		// A writer in formatting data does not make it the output destination.
		fixedParams--
	}
	for index := range fixedParams {
		if isResponseWriter(signature.Params().At(index).Type()) {
			return true
		}
		if index < len(call.Args) && isResponseWriter(info.TypeOf(call.Args[index])) {
			return true
		}
	}
	return false
}

func reportErrorTextArguments(pass *analysis.Pass, errorType *types.Interface, call *ast.CallExpr) {
	for _, argument := range call.Args {
		for node := range ast.Preorder(argument) {
			if isErrorTextCall(pass.TypesInfo, errorType, node) {
				pass.Reportf(node.Pos(), diagnosticMessage)
			}
		}
	}
}

// isErrorTextCall reports whether node is a call of Error() on a value that implements error.
func isErrorTextCall(typeInfo *types.Info, errorType *types.Interface, node ast.Node) bool {
	call, isCall := node.(*ast.CallExpr)
	if !isCall || len(call.Args) != 0 {
		return false
	}
	selector, isSelector := ast.Unparen(call.Fun).(*ast.SelectorExpr)
	return isSelector && selector.Sel.Name == "Error" && types.Implements(typeInfo.TypeOf(selector.X), errorType)
}

func isResponseWriter(valueType types.Type) bool {
	named, isNamed := types.Unalias(valueType).(*types.Named)
	return isNamed && named.Obj().Pkg() != nil &&
		named.Obj().Pkg().Path() == "net/http" && named.Obj().Name() == "ResponseWriter"
}

func methodSelection(info *types.Info, expression ast.Expr) *types.Selection {
	selector, isSelector := ast.Unparen(expression).(*ast.SelectorExpr)
	if !isSelector {
		return nil
	}
	selection := info.Selections[selector]
	if selection != nil && selection.Kind() != types.FieldVal {
		return selection
	}
	return nil
}
