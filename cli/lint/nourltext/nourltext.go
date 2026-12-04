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

func run(pass *analysis.Pass) (any, error) {
	files, _ := pass.ResultOf[inspect.Analyzer].(*inspector.Inspector)
	for cursor := range files.Root().Preorder((*ast.BinaryExpr)(nil), (*ast.CallExpr)(nil)) {
		if joinsURL(pass.TypesInfo, cursor) {
			pass.Reportf(cursor.Node().Pos(), diagnosticMessage)
		}
	}
	return nil, nil //nolint:nilnil // An analyzer without ResultType must return a nil result.
}

func joinsURL(info *types.Info, cursor inspector.Cursor) bool {
	switch expression := cursor.Node().(type) {
	case *ast.BinaryExpr:
		return joinsURLText(info, cursor, expression)
	case *ast.CallExpr:
		return joinsURLInCall(info, expression)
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

func joinsURLInCall(info *types.Info, call *ast.CallExpr) bool {
	if len(call.Args) < 2 || spreadsEmptyArguments(call) {
		return false
	}
	callee := typeutil.Callee(info, call)
	if isFunction(callee, "strings", "Join") {
		literal, ok := ast.Unparen(call.Args[0]).(*ast.CompositeLit)
		return ok && len(literal.Elts) > 1 && hasURLScheme(leadingText(info, firstElement(info, literal)))
	}
	format, _ := constantText(info, call.Args[0])
	return hasURLScheme(format) && isFunction(callee, "fmt", "Sprintf")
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

func throughParentheses(cursor inspector.Cursor) inspector.Cursor {
	for parent := cursor.Parent(); parent.Node() != nil; parent = parent.Parent() {
		if _, isParenthesis := parent.Node().(*ast.ParenExpr); !isParenthesis {
			break
		}
		cursor = parent
	}
	return cursor
}
