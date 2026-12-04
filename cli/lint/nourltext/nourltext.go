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

// Analyzer reports text joins and fmt.Sprintf formats that start with an HTTP URL scheme.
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
		return joinsURLText(info, expression)
	case *ast.CallExpr:
		return joinsURLInCall(info, expression)
	default:
		return false
	}
}

func joinsURLText(info *types.Info, join *ast.BinaryExpr) bool {
	if join.Op != token.ADD || info.Types[join].Value != nil {
		return false
	}
	return startsWithURLScheme(info, join.X)
}

func joinsURLInCall(info *types.Info, call *ast.CallExpr) bool {
	return len(call.Args) > 1 && isFunction(typeutil.Callee(info, call), "fmt", "Sprintf") && startsWithURLScheme(info, call.Args[0])
}

func isFunction(object types.Object, path string, name string) bool {
	function, ok := object.(*types.Func)
	return ok && function.Name() == name && function.Pkg() != nil && function.Pkg().Path() == path
}

func startsWithURLScheme(typeInfo *types.Info, expression ast.Expr) bool {
	value := typeInfo.Types[expression].Value
	if value == nil || value.Kind() != constant.String {
		return false
	}
	text := strings.ToLower(constant.StringVal(value))
	return strings.HasPrefix(text, "http://") || strings.HasPrefix(text, "https://")
}
