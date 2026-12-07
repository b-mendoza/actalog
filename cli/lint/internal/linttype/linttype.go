// Package linttype matches Go types in analyzer rules.
package linttype

import (
	"go/ast"
	"go/types"

	"golang.org/x/tools/go/types/typeutil"
)

// ResponseWriterInterface returns the net/http.ResponseWriter interface in the package dependencies, or nil if absent.
func ResponseWriterInterface(pkg *types.Package) *types.Interface {
	for _, dependency := range typeutil.Dependencies(pkg) {
		if dependency.Path() != "net/http" {
			continue
		}
		object := dependency.Scope().Lookup("ResponseWriter")
		if object == nil {
			return nil
		}
		responseWriter, _ := object.Type().Underlying().(*types.Interface)
		return responseWriter
	}
	return nil
}

// IsNamed reports whether valueType names the type in the given package.
func IsNamed(valueType types.Type, packagePath string, name string) bool {
	named, ok := types.Unalias(valueType).(*types.Named)
	return ok && named.Obj().Pkg() != nil && named.Obj().Pkg().Path() == packagePath && named.Obj().Name() == name
}

// Dereference removes one pointer layer. It does not follow defined pointer types.
func Dereference(valueType types.Type) types.Type {
	unaliased := types.Unalias(valueType)
	if pointer, ok := unaliased.(*types.Pointer); ok {
		return pointer.Elem()
	}
	return unaliased
}

// Selection returns the recorded selection for expression, or nil when expression has none.
func Selection(info *types.Info, expression ast.Expr) *types.Selection {
	selector, ok := ast.Unparen(expression).(*ast.SelectorExpr)
	if !ok {
		return nil
	}
	return info.Selections[selector]
}
