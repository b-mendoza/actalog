// Package nopanicvalue reports uses of a recovered panic value.
package nopanicvalue

import (
	"go/ast"
	"go/token"
	"go/types"

	"golang.org/x/tools/go/analysis"
	"golang.org/x/tools/go/analysis/passes/inspect"
	"golang.org/x/tools/go/ast/inspector"
	"golang.org/x/tools/go/types/typeutil"
)

const diagnosticMessage = "a panic value can contain private data; compare it without disclosure and record only that a panic occurred"

const httpPanicDiagnosticMessage = "do not re-raise the recovered value in HTTP code; net/http's server recovers it and writes the value to Server.ErrorLog, which can disclose private data; after recording the failure, call panic(http.ErrAbortHandler) to abort the response without a log of the value"

// Analyzer reports recovered panic values used for anything except comparisons or a repeated panic outside HTTP code.
var Analyzer = &analysis.Analyzer{
	Name:     "nopanicvalue",
	Doc:      "report recovered panic values used for anything except comparisons or a repeated panic outside HTTP code",
	Requires: []*analysis.Analyzer{inspect.Analyzer},
	Run:      run,
}

func run(pass *analysis.Pass) (any, error) {
	files, _ := pass.ResultOf[inspect.Analyzer].(*inspector.Inspector)
	root := files.Root()
	for call := range root.Preorder((*ast.CallExpr)(nil)) {
		if isBuiltinCall(pass.TypesInfo, call.Node(), "recover") {
			checkRecoveredValue(pass, root, call)
		}
	}

	return nil, nil //nolint:nilnil // An analyzer without ResultType must return a nil result.
}

func checkRecoveredValue(pass *analysis.Pass, root inspector.Cursor, call inspector.Cursor) {
	if isAllowedUse(pass, call) {
		return
	}
	target := boundTarget(call)
	if target != nil && target.Name == "_" {
		return
	}
	variable, isVariable := pass.TypesInfo.ObjectOf(target).(*types.Var)
	if !isVariable {
		reportUse(pass, call)
		return
	}
	for use := range root.Preorder((*ast.Ident)(nil)) {
		identifier, _ := use.Node().(*ast.Ident)
		if pass.TypesInfo.Uses[identifier] == variable && !isAllowedUse(pass, use) {
			reportUse(pass, use)
		}
	}
}

// isAllowedUse permits comparisons because they do not disclose the value.
func isAllowedUse(pass *analysis.Pass, value inspector.Cursor) bool {
	switch parent := value.Parent().Node().(type) {
	case *ast.ExprStmt:
		return true
	case *ast.ParenExpr:
		return isAllowedUse(pass, value.Parent())
	case *ast.BinaryExpr:
		return parent.Op == token.EQL || parent.Op == token.NEQ
	case *ast.CallExpr:
		return isBuiltinCall(pass.TypesInfo, parent, "panic") && !inHTTPFunction(pass.TypesInfo, value)
	default:
		return false
	}
}

// boundTarget returns the name that receives the recovered value, or nil when the
// value goes to anything except a plain name.
func boundTarget(call inspector.Cursor) *ast.Ident {
	var targets []ast.Expr
	var values []ast.Expr
	switch parent := call.Parent().Node().(type) {
	case *ast.AssignStmt:
		targets, values = parent.Lhs, parent.Rhs
	case *ast.ValueSpec:
		for _, name := range parent.Names {
			targets = append(targets, name)
		}
		values = parent.Values
	}
	for index, value := range values {
		if value == call.Node() && index < len(targets) {
			identifier, _ := targets[index].(*ast.Ident)
			return identifier
		}
	}
	return nil
}

func reportUse(pass *analysis.Pass, value inspector.Cursor) {
	message := diagnosticMessage
	parent := value.Parent()
	for {
		if _, ok := parent.Node().(*ast.ParenExpr); !ok {
			break
		}
		parent = parent.Parent()
	}
	if isBuiltinCall(pass.TypesInfo, parent.Node(), "panic") && inHTTPFunction(pass.TypesInfo, value) {
		message = httpPanicDiagnosticMessage
	}
	pass.Reportf(value.Node().Pos(), "%s", message)
}

// inHTTPFunction includes enclosing functions so deferred closures inherit the
// server's disclosure boundary without depending on parameter names.
func inHTTPFunction(typeInfo *types.Info, value inspector.Cursor) bool {
	for parent := value.Parent(); parent.Node() != nil; parent = parent.Parent() {
		var functionType *ast.FuncType
		switch function := parent.Node().(type) {
		case *ast.FuncDecl:
			functionType = function.Type
		case *ast.FuncLit:
			functionType = function.Type
		default:
			continue
		}
		if hasHTTPParameter(typeInfo, functionType.Params) {
			return true
		}
	}
	return false
}

func hasHTTPParameter(typeInfo *types.Info, parameters *ast.FieldList) bool {
	for _, parameter := range parameters.List {
		parameterType := types.Unalias(typeInfo.TypeOf(parameter.Type))
		pointer, isPointer := parameterType.(*types.Pointer)
		if isPointer && isHTTPType(pointer.Elem(), "Request") {
			return true
		}
		if !isPointer && isHTTPType(parameterType, "ResponseWriter") {
			return true
		}
	}
	return false
}

func isHTTPType(parameter types.Type, name string) bool {
	named, ok := types.Unalias(parameter).(*types.Named)
	return ok && named.Obj().Pkg() != nil && named.Obj().Pkg().Path() == "net/http" && named.Obj().Name() == name
}

func isBuiltinCall(typeInfo *types.Info, node ast.Node, name string) bool {
	call, isCall := node.(*ast.CallExpr)
	if !isCall {
		return false
	}
	builtin, isBuiltin := typeutil.Callee(typeInfo, call).(*types.Builtin)
	return isBuiltin && builtin.Name() == name
}
