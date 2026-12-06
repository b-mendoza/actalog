// Package nopanicvalue reports uses of a recovered panic value.
package nopanicvalue

import (
	"go/ast"
	"go/token"
	"go/types"

	"golang.org/x/tools/go/analysis"
	"golang.org/x/tools/go/analysis/passes/inspect"
	"golang.org/x/tools/go/ast/edge"
	"golang.org/x/tools/go/ast/inspector"
	"golang.org/x/tools/go/types/typeutil"
)

const diagnosticMessage = "a panic value can contain private data; compare it without disclosure and record only that a panic occurred; in HTTP code, call panic(http.ErrAbortHandler) instead of re-raising the recovered value, because net/http writes that value to Server.ErrorLog"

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
	target := assignedTarget(call.UnparenEnclosing())
	variable, isVariable := pass.TypesInfo.ObjectOf(target).(*types.Var)
	if !isVariable || variable.Kind() == types.ResultVar || variable.Kind() == types.PackageVar {
		pass.Reportf(call.Node().Pos(), diagnosticMessage)
		return
	}
	checkVariableUses(pass, root, variable)
}

func checkVariableUses(pass *analysis.Pass, root inspector.Cursor, variable *types.Var) {
	for use := range root.Preorder((*ast.Ident)(nil)) {
		identifier, _ := use.Node().(*ast.Ident)
		if pass.TypesInfo.Uses[identifier] == variable && !isAllowedUse(pass, use) {
			pass.Reportf(use.Node().Pos(), diagnosticMessage)
		}
	}
}

func isAllowedUse(pass *analysis.Pass, value inspector.Cursor) bool {
	value = value.UnparenEnclosing()
	if isComparison(value) || isDiscardOrWrite(value) {
		return true
	}
	return value.ParentEdgeKind() == edge.CallExpr_Args &&
		isBuiltinCall(pass.TypesInfo, value.Parent().Node(), "panic") && !inHTTPFunction(pass.TypesInfo, value)
}

// Comparisons do not disclose the value.
func isComparison(value inspector.Cursor) bool {
	switch parent := value.Parent().Node().(type) {
	case *ast.BinaryExpr:
		return parent.Op == token.EQL || parent.Op == token.NEQ
	case *ast.SwitchStmt:
		return value.ParentEdgeKind() == edge.SwitchStmt_Tag
	case *ast.CaseClause:
		// A case without a switch tag compares its value with true.
		_, isExpressionSwitch := value.Parent().Parent().Parent().Node().(*ast.SwitchStmt)
		return isExpressionSwitch
	default:
		return false
	}
}

func isDiscardOrWrite(value inspector.Cursor) bool {
	switch parent := value.Parent().Node().(type) {
	case *ast.ExprStmt, *ast.DeferStmt:
		return true
	case *ast.RangeStmt:
		return parent.Key == value.Node() || parent.Value == value.Node()
	case *ast.AssignStmt:
		if value.ParentEdgeKind() == edge.AssignStmt_Lhs {
			return parent.Tok == token.ASSIGN || parent.Tok == token.DEFINE
		}
	}

	target := assignedTarget(value)
	return target != nil && target.Name == "_"
}

func assignedTarget(value inspector.Cursor) *ast.Ident {
	kind, index := value.ParentEdge()
	if kind == edge.AssignStmt_Rhs {
		assignment, _ := value.Parent().Node().(*ast.AssignStmt)
		target, _ := ast.Unparen(assignment.Lhs[index]).(*ast.Ident)
		return target
	}
	if kind == edge.ValueSpec_Values {
		spec, _ := value.Parent().Node().(*ast.ValueSpec)
		return spec.Names[index]
	}
	return nil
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
