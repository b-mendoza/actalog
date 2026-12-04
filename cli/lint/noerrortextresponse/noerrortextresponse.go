// Package noerrortextresponse reports error text written to HTTP responses.
package noerrortextresponse

import (
	"go/ast"
	"go/token"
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
	aliases := collectMethodAliases(pass, file)
	for node := range ast.Preorder(file) {
		if call, isCall := node.(*ast.CallExpr); isCall && writesResponse(pass.TypesInfo, call, writerType, aliases) {
			reportErrorTextArguments(pass, errorMethod, call, aliases)
		}
	}
}

func writesResponse(info *types.Info, call *ast.CallExpr, writerType *types.Interface, aliases methodAliases) bool {
	callee := info.Types[call.Fun]
	if !callee.IsValue() {
		return false
	}
	return hasWriterReceiver(aliases.resolve(info, call.Fun), writerType) ||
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

func reportErrorTextArguments(pass *analysis.Pass, errorMethod types.Object, call *ast.CallExpr, aliases methodAliases) {
	for _, argument := range call.Args {
		if literal := wrappedfunclit.Literal(argument, pass.TypesInfo); literal != nil {
			reportCallbackReturnText(pass, errorMethod, literal, aliases)
			continue
		}
		reportErrorText(pass, errorMethod, argument, aliases)
	}
}

func reportCallbackReturnText(pass *analysis.Pass, errorMethod types.Object, literal *ast.FuncLit, aliases methodAliases) {
	ast.Inspect(literal.Body, func(node ast.Node) bool {
		switch node := node.(type) {
		case *ast.FuncLit:
			return false
		case *ast.ReturnStmt:
			reportErrorText(pass, errorMethod, node, aliases)
			return false
		}
		return true
	})
}

func reportErrorText(pass *analysis.Pass, errorMethod types.Object, root ast.Node, aliases methodAliases) {
	ast.Inspect(root, func(node ast.Node) bool {
		switch node := node.(type) {
		case *ast.FuncLit:
			return false
		case *ast.CallExpr:
			checkErrorTextCall(pass, errorMethod, node, aliases)
		}
		return true
	})
}

func checkErrorTextCall(pass *analysis.Pass, errorMethod types.Object, call *ast.CallExpr, aliases methodAliases) {
	if selection := aliases.resolve(pass.TypesInfo, call.Fun); selection != nil {
		method := selection.Obj()
		if method.Name() == errorMethod.Name() && types.Identical(method.Type(), errorMethod.Type()) {
			pass.Reportf(call.Pos(), diagnosticMessage)
		}
	}
	// An immediately invoked literal supplies its result, not a callback.
	if literal := wrappedfunclit.Literal(call.Fun, pass.TypesInfo); literal != nil {
		reportErrorText(pass, errorMethod, literal.Body, aliases)
	}
}

// methodAliases records local initializers, not assignments that need flow analysis.
// A later write or address use removes the alias before any call is checked.
type methodAliases map[types.Object]*types.Selection

func collectMethodAliases(pass *analysis.Pass, file *ast.File) methodAliases {
	aliases := make(methodAliases)
	info := pass.TypesInfo
	for node := range ast.Preorder(file) {
		switch node := node.(type) {
		case *ast.AssignStmt:
			aliases.recordAssignment(info, node)
		case *ast.ValueSpec:
			aliases.recordDeclaration(pass, node)
		case *ast.RangeStmt:
			aliases.forget(info, node.Key)
			aliases.forget(info, node.Value)
		case *ast.UnaryExpr:
			if node.Op == token.AND {
				aliases.forget(info, node.X)
			}
		}
	}
	return aliases
}

func (aliases methodAliases) recordAssignment(info *types.Info, assignment *ast.AssignStmt) {
	for index, target := range assignment.Lhs {
		aliases.forget(info, target)
		identifier, isIdentifier := target.(*ast.Ident)
		if isIdentifier && len(assignment.Lhs) == len(assignment.Rhs) {
			aliases.record(info, info.Defs[identifier], assignment.Rhs[index])
		}
	}
}

func (aliases methodAliases) recordDeclaration(pass *analysis.Pass, declaration *ast.ValueSpec) {
	if len(declaration.Names) != len(declaration.Values) {
		return
	}
	for index, identifier := range declaration.Names {
		object := pass.TypesInfo.Defs[identifier]
		if object != nil && object.Parent() != pass.Pkg.Scope() {
			aliases.record(pass.TypesInfo, object, declaration.Values[index])
		}
	}
}

func (aliases methodAliases) record(info *types.Info, object types.Object, value ast.Expr) {
	if selection := methodSelection(info, value); object != nil && selection != nil {
		aliases[object] = selection
	}
}

func (aliases methodAliases) forget(info *types.Info, expression ast.Expr) {
	if identifier, ok := ast.Unparen(expression).(*ast.Ident); ok {
		delete(aliases, info.Uses[identifier])
	}
}

func (aliases methodAliases) resolve(info *types.Info, expression ast.Expr) *types.Selection {
	if identifier, ok := ast.Unparen(expression).(*ast.Ident); ok {
		return aliases[info.Uses[identifier]]
	}
	return methodSelection(info, expression)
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
