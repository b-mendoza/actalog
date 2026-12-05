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

// Analyzer reports text joins that start with an HTTP URL scheme.
var Analyzer = &analysis.Analyzer{
	Name:     "nourltext",
	Doc:      "report URLs built by joining text that starts with an HTTP URL scheme",
	Requires: []*analysis.Analyzer{inspect.Analyzer},
	Run:      run,
}

// Corpus measurements support skipping regrouped concatenations and split schemes.
// The rule also skips literal strings.Join calls and fmt.Sprintf aliases.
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
	// Check the outermost chain so a suffix with a scheme is not a URL prefix.
	parent, _ := cursor.UnparenEnclosing().Parent().Node().(*ast.BinaryExpr)
	return (parent == nil || parent.Op != token.ADD) && hasURLScheme(concatenationPrefix(info, join.X))
}

func concatenationPrefix(info *types.Info, operand ast.Expr) string {
	for {
		join, ok := operand.(*ast.BinaryExpr)
		if !ok || join.Op != token.ADD || info.Types[operand].Value != nil {
			return constantText(info, operand)
		}
		operand = join.X
	}
}

func joinsURLInCall(info *types.Info, call *ast.CallExpr) bool {
	if len(call.Args) < 2 || spreadsEmptyArguments(call) {
		return false
	}
	return isSprintf(typeutil.Callee(info, call)) && hasURLScheme(constantText(info, call.Args[0]))
}

func isSprintf(object types.Object) bool {
	function, ok := object.(*types.Func)
	return ok && function.Name() == "Sprintf" && function.Pkg() != nil && function.Pkg().Path() == "fmt"
}

func spreadsEmptyArguments(call *ast.CallExpr) bool {
	if !call.Ellipsis.IsValid() || len(call.Args) != 2 {
		return false
	}
	literal, ok := ast.Unparen(call.Args[1]).(*ast.CompositeLit)
	return ok && len(literal.Elts) == 0
}

func hasURLScheme(text string) bool {
	text = strings.ToLower(text)
	return strings.HasPrefix(text, "http://") || strings.HasPrefix(text, "https://")
}

func constantText(info *types.Info, expression ast.Expr) string {
	value := info.Types[expression].Value
	if value == nil || value.Kind() != constant.String {
		return ""
	}
	return constant.StringVal(value)
}
