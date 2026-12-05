// Package noerrortextresponse reports error text written to HTTP responses.
package noerrortextresponse

import (
	"go/ast"
	"go/types"

	"golang.org/x/tools/go/analysis"

	"actalog/lint/internal/linttype"
	"actalog/lint/internal/wrappedfunclit"
)

const diagnosticMessage = "send a fixed public message instead of this error text; " +
	"parser and provider error text can contain private URLs and storage keys"

// Analyzer reports Error() calls in the arguments of a call that writes an HTTP response.
var Analyzer = &analysis.Analyzer{
	Name: "noerrortextresponse",
	Doc:  "report Error() calls in the arguments of a call that takes or acts on an http.ResponseWriter",
	Run:  run,
}

// Corpus measurements support skipping local method aliases and Error method expressions.
func run(pass *analysis.Pass) (any, error) {
	if writerType := linttype.ResponseWriterInterface(pass.Pkg); writerType != nil {
		errorType := types.Universe.Lookup("error").Type()
		errorMethod, _, _ := types.LookupFieldOrMethod(errorType, false, nil, "Error")
		for _, file := range pass.Files {
			checkFile(pass, file, errorMethod, writerType)
		}
	}

	return nil, nil //nolint:nilnil // An analyzer without ResultType must return a nil result.
}

func checkFile(pass *analysis.Pass, file *ast.File, errorMethod types.Object, writerType *types.Interface) {
	for node := range ast.Preorder(file) {
		if call, isCall := node.(*ast.CallExpr); isCall && writesResponse(pass.TypesInfo, call, writerType) {
			reportErrorTextArguments(pass, errorMethod, call)
		}
	}
}

func writesResponse(info *types.Info, call *ast.CallExpr, writerType *types.Interface) bool {
	callee := info.Types[call.Fun]
	if !callee.IsValue() {
		return false
	}
	return hasWriterReceiver(methodSelection(info, call.Fun), writerType) ||
		takesResponseWriter(info, call, callee.Type, writerType)
}

func hasWriterReceiver(selection *types.Selection, writerType *types.Interface) bool {
	if selection == nil {
		return false
	}
	receiver := selection.Recv()
	if types.Implements(receiver, writerType) {
		return true
	}
	if selection.Kind() != types.MethodVal {
		return false
	}
	method := selection.Obj()
	withoutAddress, _, needsAddress := types.LookupFieldOrMethod(receiver, false, method.Pkg(), method.Name())
	return withoutAddress == nil && needsAddress && types.Implements(types.NewPointer(receiver), writerType)
}

func takesResponseWriter(info *types.Info, call *ast.CallExpr, calleeType types.Type, writerType *types.Interface) bool {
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
		if types.Implements(signature.Params().At(index).Type(), writerType) {
			return true
		}
		if index < len(call.Args) && types.Implements(info.TypeOf(call.Args[index]), writerType) {
			return true
		}
	}
	return false
}

func reportErrorTextArguments(pass *analysis.Pass, errorMethod types.Object, call *ast.CallExpr) {
	for _, argument := range call.Args {
		if literal := wrappedfunclit.Literal(argument, pass.TypesInfo); literal != nil {
			reportCallbackReturnText(pass, errorMethod, literal)
			continue
		}
		reportErrorText(pass, errorMethod, argument)
	}
}

func reportCallbackReturnText(pass *analysis.Pass, errorMethod types.Object, literal *ast.FuncLit) {
	ast.Inspect(literal.Body, func(node ast.Node) bool {
		switch node := node.(type) {
		case *ast.FuncLit:
			return false
		case *ast.ReturnStmt:
			reportErrorText(pass, errorMethod, node)
			return false
		}
		return true
	})
}

func reportErrorText(pass *analysis.Pass, errorMethod types.Object, root ast.Node) {
	ast.Inspect(root, func(node ast.Node) bool {
		switch node := node.(type) {
		case *ast.FuncLit:
			return false
		case *ast.CallExpr:
			checkErrorTextCall(pass, errorMethod, node)
		}
		return true
	})
}

func checkErrorTextCall(pass *analysis.Pass, errorMethod types.Object, call *ast.CallExpr) {
	if selection := methodSelection(pass.TypesInfo, call.Fun); selection != nil && selection.Kind() == types.MethodVal {
		method := selection.Obj()
		if method.Name() == errorMethod.Name() && types.Identical(method.Type(), errorMethod.Type()) {
			pass.Reportf(call.Pos(), diagnosticMessage)
		}
	}
	// An immediately invoked literal supplies its result, not a callback.
	if literal := wrappedfunclit.Literal(call.Fun, pass.TypesInfo); literal != nil {
		reportErrorText(pass, errorMethod, literal.Body)
	}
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
