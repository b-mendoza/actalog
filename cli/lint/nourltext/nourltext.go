// Package nourltext reports URLs built by joining text.
package nourltext

import (
	"go/ast"
	"go/constant"
	"go/token"
	"go/types"
	"strings"

	"golang.org/x/tools/go/analysis"
	"golang.org/x/tools/go/analysis/passes/inspect"
	"golang.org/x/tools/go/ast/edge"
	"golang.org/x/tools/go/ast/inspector"
	"golang.org/x/tools/go/types/typeutil"
)

const diagnosticMessage = "build this URL with url.URL and set each part in its own field; " +
	"joining URL text lets input change the scheme, host, or path"

const httpsScheme = "https://"

// Analyzer reports text joins that start with an HTTP URL scheme.
var Analyzer = &analysis.Analyzer{
	Name:     "nourltext",
	Doc:      "report URLs built by joining text that starts with an HTTP URL scheme",
	Requires: []*analysis.Analyzer{inspect.Analyzer},
	Run:      run,
}

type formatterBindings map[inspector.Cursor]map[*types.Var]token.Pos

func run(pass *analysis.Pass) (any, error) {
	files, _ := pass.ResultOf[inspect.Analyzer].(*inspector.Inspector)
	bindings := make(formatterBindings)
	for cursor := range files.Root().Preorder((*ast.BinaryExpr)(nil), (*ast.CallExpr)(nil)) {
		if joinsURL(pass.TypesInfo, cursor, bindings) {
			pass.Reportf(cursor.Node().Pos(), diagnosticMessage)
		}
	}
	return nil, nil //nolint:nilnil // An analyzer without ResultType must return a nil result.
}

func joinsURL(info *types.Info, cursor inspector.Cursor, bindings formatterBindings) bool {
	switch expression := cursor.Node().(type) {
	case *ast.BinaryExpr:
		return joinsURLText(info, cursor, expression)
	case *ast.CallExpr:
		return joinsURLInCall(info, cursor, expression, bindings)
	default:
		return false
	}
}

func joinsURLText(info *types.Info, cursor inspector.Cursor, join *ast.BinaryExpr) bool {
	if join.Op != token.ADD || info.Types[join].Value != nil {
		return false
	}
	// Report the whole chain once, independent of its parentheses.
	parent, _ := throughParentheses(cursor).Parent().Node().(*ast.BinaryExpr)
	return (parent == nil || parent.Op != token.ADD) && hasURLScheme(leadingText(info, join))
}

func joinsURLInCall(info *types.Info, cursor inspector.Cursor, call *ast.CallExpr, bindings formatterBindings) bool {
	if len(call.Args) < 2 || spreadsEmptyArguments(call) {
		return false
	}
	callee := typeutil.Callee(info, call)
	if isFunction(callee, "strings", "Join") {
		literal, ok := ast.Unparen(call.Args[0]).(*ast.CompositeLit)
		return ok && len(literal.Elts) > 1 && hasURLScheme(leadingText(info, firstElement(info, literal)))
	}
	format, _ := constantText(info, call.Args[0])
	return hasURLScheme(format) && bindings.isFormatter(info, cursor, callee)
}

func isFunction(object types.Object, path string, name string) bool {
	function, ok := object.(*types.Func)
	return ok && function.Name() == name && function.Pkg() != nil && function.Pkg().Path() == path
}

func spreadsEmptyArguments(call *ast.CallExpr) bool {
	if !call.Ellipsis.IsValid() || len(call.Args) != 2 {
		return false
	}
	literal, ok := ast.Unparen(call.Args[1]).(*ast.CompositeLit)
	return ok && len(literal.Elts) == 0
}

func firstElement(info *types.Info, literal *ast.CompositeLit) ast.Expr {
	for index, element := range literal.Elts {
		keyed, ok := element.(*ast.KeyValueExpr)
		if !ok && index == 0 {
			return element
		}
		if ok && constant.Sign(info.Types[keyed.Key].Value) == 0 {
			return keyed.Value
		}
	}
	return nil
}

func hasURLScheme(text string) bool {
	text = strings.ToLower(text)
	return strings.HasPrefix(text, "http://") || strings.HasPrefix(text, httpsScheme)
}

func constantText(info *types.Info, expression ast.Expr) (string, bool) {
	value := info.Types[expression].Value
	if value == nil || value.Kind() != constant.String {
		return "", false
	}
	return constant.StringVal(value), true
}

func leadingText(info *types.Info, expression ast.Expr) string {
	var prefix strings.Builder
	appendLeadingText(info, expression, &prefix)
	return prefix.String()
}

// Return false at the first nonconstant operand or when the prefix is long enough.
func appendLeadingText(info *types.Info, expression ast.Expr, prefix *strings.Builder) bool {
	if text, ok := constantText(info, expression); ok {
		prefix.WriteString(text[:min(len(text), len(httpsScheme)-prefix.Len())])
		return prefix.Len() < len(httpsScheme)
	}
	join, ok := ast.Unparen(expression).(*ast.BinaryExpr)
	return ok && join.Op == token.ADD &&
		appendLeadingText(info, join.X, prefix) && appendLeadingText(info, join.Y, prefix)
}

func (bindings formatterBindings) isFormatter(info *types.Info, call inspector.Cursor, callee types.Object) bool {
	if isFunction(callee, "fmt", "Sprintf") {
		return true
	}
	variable, ok := callee.(*types.Var)
	return ok && bindings.isLocalFormatter(info, call, variable)
}

func (bindings formatterBindings) isLocalFormatter(info *types.Info, call inspector.Cursor, variable *types.Var) bool {
	function := enclosingFunction(call)
	if !isDeclaredInBody(function, variable) {
		return false
	}
	writes, cached := bindings[function]
	if !cached {
		writes = formatterWrites(info, function)
		bindings[function] = writes
	}
	pos := writes[variable]
	return pos.IsValid() && pos < call.Node().Pos()
}

func formatterWrites(info *types.Info, function inspector.Cursor) map[*types.Var]token.Pos {
	writes := make(map[*types.Var]token.Pos)
	for use := range function.Preorder((*ast.Ident)(nil)) {
		identifier, _ := use.Node().(*ast.Ident)
		variable, ok := info.ObjectOf(identifier).(*types.Var)
		if !ok {
			continue
		}
		value, isWrite := assignmentValue(throughParentheses(use))
		if !isWrite {
			continue
		}
		if _, assigned := writes[variable]; assigned || !isSprintfValue(info, value) || enclosingFunction(use) != function {
			// Keep the entry so a later write cannot make an ambiguous binding valid.
			writes[variable] = token.NoPos
			continue
		}
		writes[variable] = identifier.Pos()
	}
	return writes
}

func enclosingFunction(cursor inspector.Cursor) inspector.Cursor {
	for function := range cursor.Enclosing((*ast.FuncDecl)(nil), (*ast.FuncLit)(nil)) {
		return function
	}
	return inspector.Cursor{}
}

func isDeclaredInBody(function inspector.Cursor, variable *types.Var) bool {
	if !function.Valid() {
		return false
	}
	var body *ast.BlockStmt
	switch node := function.Node().(type) {
	case *ast.FuncDecl:
		body = node.Body
	case *ast.FuncLit:
		body = node.Body
	}
	return body != nil && body.Pos() < variable.Pos() && variable.Pos() < body.End()
}

func throughParentheses(cursor inspector.Cursor) inspector.Cursor {
	for parent := cursor.Parent(); parent.Node() != nil; parent = parent.Parent() {
		if _, isParenthesis := parent.Node().(*ast.ParenExpr); !isParenthesis {
			break
		}
		cursor = parent
	}
	return cursor
}

func assignmentValue(cursor inspector.Cursor) (ast.Expr, bool) {
	kind, index := cursor.ParentEdge()
	switch parent := cursor.Parent().Node().(type) {
	case *ast.AssignStmt:
		return valueAt(parent.Rhs, index), kind == edge.AssignStmt_Lhs
	case *ast.ValueSpec:
		return valueAt(parent.Values, index), kind == edge.ValueSpec_Names && len(parent.Values) > 0
	case *ast.RangeStmt:
		return nil, kind == edge.RangeStmt_Key || kind == edge.RangeStmt_Value
	case *ast.UnaryExpr:
		// Taking the address permits a write the analyzer cannot see.
		return nil, parent.Op == token.AND
	default:
		return nil, false
	}
}

func valueAt(values []ast.Expr, index int) ast.Expr {
	if index < 0 || index >= len(values) {
		return nil
	}
	return values[index]
}

func isSprintfValue(info *types.Info, expression ast.Expr) bool {
	switch expression := ast.Unparen(expression).(type) {
	case *ast.Ident:
		return isFunction(info.Uses[expression], "fmt", "Sprintf")
	case *ast.SelectorExpr:
		return isFunction(info.Uses[expression.Sel], "fmt", "Sprintf")
	default:
		return false
	}
}
