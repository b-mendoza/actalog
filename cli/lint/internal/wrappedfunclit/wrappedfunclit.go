// Package wrappedfunclit identifies function literals behind parentheses and conversions.
package wrappedfunclit

import (
	"go/ast"
	"go/types"
)

// IsLiteral reports whether parentheses and function-type conversions wrap a function literal.
func IsLiteral(expression ast.Expr, info *types.Info) bool {
	return Literal(expression, info) != nil
}

// Literal returns the function literal after removing parentheses and function-type conversions.
func Literal(expression ast.Expr, info *types.Info) *ast.FuncLit {
	for {
		expression = ast.Unparen(expression)
		call, isCall := expression.(*ast.CallExpr)
		if !isCall || len(call.Args) != 1 || !isFunctionType(info.Types[call.Fun]) {
			literal, _ := expression.(*ast.FuncLit)
			return literal
		}
		expression = call.Args[0]
	}
}

func isFunctionType(value types.TypeAndValue) bool {
	if !value.IsType() {
		return false
	}
	// A function literal can convert to a type parameter only if its type set permits the conversion.
	if _, isTypeParameter := types.Unalias(value.Type).(*types.TypeParam); isTypeParameter {
		return true
	}
	_, isSignature := value.Type.Underlying().(*types.Signature)
	return isSignature
}
