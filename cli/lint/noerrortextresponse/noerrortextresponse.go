// Package noerrortextresponse reports error text written to HTTP responses.
package noerrortextresponse

import (
	"go/ast"
	"go/types"

	"golang.org/x/tools/go/analysis"

	"actalog/lint/internal/linttype"
	"actalog/lint/internal/wrappedfunclit"
)

const diagnosticMessage = "send a fixed public message instead of this error text; parser and provider error text can contain private URLs and storage keys"

// Analyzer reports Error() calls in the arguments of a call that writes an HTTP response.
var Analyzer = &analysis.Analyzer{
	Name: "noerrortextresponse",
	Doc:  "report Error() calls in response-write arguments. A writer receiver matches only http.ResponseWriter methods, not methods such as WriteString. Method expressions can still match through a writer parameter.",
	Run:  run,
}

// Corpus measurements support skipping local method aliases and Error method expressions.
// Callback result tracing follows only direct writes to variables used in a return.
func run(pass *analysis.Pass) (any, error) {
	if writerType := linttype.ResponseWriterInterface(pass.Pkg); writerType != nil {
		for _, file := range pass.Files {
			checkFile(pass, file, writerType)
		}
	}

	return nil, nil //nolint:nilnil // An analyzer without ResultType must return a nil result.
}

func checkFile(pass *analysis.Pass, file *ast.File, writerType *types.Interface) {
	for node := range ast.Preorder(file) {
		if call, isCall := node.(*ast.CallExpr); isCall && writesResponse(pass.TypesInfo, call, writerType) {
			reportErrorTextArguments(pass, call)
		}
	}
}

func writesResponse(info *types.Info, call *ast.CallExpr, writerType *types.Interface) bool {
	callee := info.Types[call.Fun]
	if !callee.IsValue() {
		return false
	}
	selector, _ := ast.Unparen(call.Fun).(*ast.SelectorExpr)
	if selection := info.Selections[selector]; selection != nil && matchesMethod(selection.Obj(), writerType) {
		receiver := selection.Recv()
		if types.Implements(receiver, writerType) || types.Implements(types.NewPointer(receiver), writerType) {
			return true
		}
	}
	return takesResponseWriter(info, call, callee.Type, writerType)
}

func matchesMethod(object types.Object, contract types.Type) bool {
	method, isMethod := object.(*types.Func)
	if !isMethod {
		return false
	}
	declared, _, _ := types.LookupFieldOrMethod(contract, false, method.Pkg(), method.Name())
	return declared != nil && types.Identical(method.Type(), declared.Type())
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
		parameter := signature.Params().At(index).Type()
		if types.Implements(parameter, writerType) ||
			index < len(call.Args) && isWriterArgument(info.TypeOf(call.Args[index]), parameter, writerType) {
			return true
		}
	}
	return false
}

func isWriterArgument(argument types.Type, parameter types.Type, writerType *types.Interface) bool {
	if !types.Implements(argument, writerType) {
		return false
	}
	write, _, _ := types.LookupFieldOrMethod(parameter, false, nil, "Write")
	return matchesMethod(write, writerType)
}

func reportErrorTextArguments(pass *analysis.Pass, call *ast.CallExpr) {
	for _, argument := range call.Args {
		if literal := wrappedfunclit.Literal(argument, pass.TypesInfo); literal != nil {
			reportCallbackText(pass, literal)
			continue
		}
		reportErrorText(pass, argument)
	}
}

func reportCallbackText(pass *analysis.Pass, literal *ast.FuncLit) {
	returned := returnedVariables(pass.TypesInfo, literal)
	ast.Inspect(literal.Body, func(node ast.Node) bool {
		switch node := node.(type) {
		case *ast.FuncLit:
			return false
		case *ast.ReturnStmt:
			reportErrorText(pass, node)
			return false
		case *ast.AssignStmt:
			reportAssignedResults(pass, returned, node.Lhs, node.Rhs)
		case *ast.ValueSpec:
			reportAssignedResults(pass, returned, node.Names, node.Values)
		}
		return true
	})
}

func returnedVariables(info *types.Info, literal *ast.FuncLit) map[*types.Var]bool {
	returned := make(map[*types.Var]bool)
	ast.Inspect(literal.Body, func(node ast.Node) bool {
		switch node := node.(type) {
		case *ast.FuncLit:
			return false
		case *ast.ReturnStmt:
			addReturnReads(info, literal, node, returned)
			return false
		}
		return true
	})
	return returned
}

func addReturnReads(info *types.Info, literal *ast.FuncLit, statement *ast.ReturnStmt, returned map[*types.Var]bool) {
	if len(statement.Results) == 0 {
		signature, _ := info.TypeOf(literal).(*types.Signature)
		for variable := range signature.Results().Variables() {
			returned[variable] = true
		}
		return
	}
	ast.Inspect(statement, func(node ast.Node) bool {
		switch node := node.(type) {
		case *ast.FuncLit:
			return false
		case *ast.Ident:
			if variable, ok := info.Uses[node].(*types.Var); ok {
				returned[variable] = true
			}
		}
		return true
	})
}

func reportAssignedResults[T ast.Expr](
	pass *analysis.Pass,
	returned map[*types.Var]bool,
	targets []T,
	values []ast.Expr,
) {
	if len(values) == 0 {
		return
	}
	for index, target := range targets {
		name, _ := ast.Unparen(target).(*ast.Ident)
		variable, _ := pass.TypesInfo.ObjectOf(name).(*types.Var)
		if !returned[variable] {
			continue
		}
		// One tuple expression can supply several targets. Report it once.
		if len(values) == 1 {
			reportErrorText(pass, values[0])
			return
		}
		reportErrorText(pass, values[index])
	}
}

func reportErrorText(pass *analysis.Pass, root ast.Node) {
	ast.Inspect(root, func(node ast.Node) bool {
		switch node := node.(type) {
		case *ast.FuncLit:
			return false
		case *ast.CallExpr:
			checkErrorTextCall(pass, node)
		}
		return true
	})
}

func checkErrorTextCall(pass *analysis.Pass, call *ast.CallExpr) {
	selector, _ := ast.Unparen(call.Fun).(*ast.SelectorExpr)
	if selection := pass.TypesInfo.Selections[selector]; selection != nil &&
		selection.Kind() == types.MethodVal &&
		matchesMethod(selection.Obj(), types.Universe.Lookup("error").Type()) {
		pass.Reportf(call.Pos(), diagnosticMessage)
	}
	// An immediately invoked literal supplies its result, not a callback.
	if literal := wrappedfunclit.Literal(call.Fun, pass.TypesInfo); literal != nil {
		reportErrorText(pass, literal.Body)
	}
}
