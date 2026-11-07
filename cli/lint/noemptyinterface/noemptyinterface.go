// Package noemptyinterface reports empty interface types.
package noemptyinterface

import (
	"go/ast"
	"go/token"
	"go/types"

	"golang.org/x/tools/go/analysis"
)

const (
	typeParameterDiagnosticMessage       = "declare an explicit type constraint; an unconstrained type parameter hides the declaration's real contract"
	redundantConstraintDiagnosticMessage = "remove the redundant any term; the other constraint terms already define the accepted types"
	valueDiagnosticMessage               = "declare the specific type this code handles; the empty interface accepts every value and defers type errors to run time"
)

// Analyzer reports empty interfaces outside required external method signatures.
var Analyzer = &analysis.Analyzer{
	Name: "noemptyinterface",
	Doc:  "report empty interface types except in signatures required by implemented external interfaces",
	Run:  run,
}

func run(pass *analysis.Pass) (any, error) {
	interfaces := importedInterfaces(pass.Pkg)
	for _, file := range pass.Files {
		checkFile(pass, file, interfaces)
	}

	return nil, nil //nolint:nilnil // An analyzer without ResultType must return a nil result.
}

func checkFile(pass *analysis.Pass, file *ast.File, interfaces []*types.Interface) {
	externalSignatures := externalSignaturePositions(pass, file, interfaces)
	constraintTerms := make(map[token.Pos]bool)
	for node := range ast.Preorder(file) {
		if externalSignatures[node.Pos()] {
			continue
		}
		switch node := node.(type) {
		case *ast.FuncType:
			appendConstraintTermPositions(pass.TypesInfo, constraintTerms, node.TypeParams)
		case *ast.TypeSpec:
			appendConstraintTermPositions(pass.TypesInfo, constraintTerms, node.TypeParams)
		default:
			reportEmptyInterface(pass, node, constraintTerms)
		}
	}
}

func appendConstraintTermPositions(typeInfo *types.Info, positions map[token.Pos]bool, typeParameters *ast.FieldList) {
	if typeParameters == nil {
		return
	}
	for _, field := range typeParameters.List {
		name, _ := typeInfo.Defs[field.Names[0]].(*types.TypeName)
		parameter, _ := name.Type().(*types.TypeParam)
		constraint, _ := parameter.Constraint().Underlying().(*types.Interface)
		appendConstraintExpressionPositions(positions, field.Type, constraint.Empty())
	}
}

func appendConstraintExpressionPositions(positions map[token.Pos]bool, expression ast.Expr, unconstrained bool) {
	positions[typeParameterConstraintPosition(expression)] = unconstrained
	expression = ast.Unparen(expression)

	if union, isUnion := expression.(*ast.BinaryExpr); isUnion && union.Op == token.OR {
		appendConstraintExpressionPositions(positions, union.X, unconstrained)
		appendConstraintExpressionPositions(positions, union.Y, unconstrained)
		return
	}

	if interfaceType, isInterfaceType := expression.(*ast.InterfaceType); isInterfaceType {
		appendEmbeddedConstraintPositions(positions, interfaceType, unconstrained)
	}
}

func appendEmbeddedConstraintPositions(positions map[token.Pos]bool, interfaceType *ast.InterfaceType, unconstrained bool) {
	for _, field := range interfaceType.Methods.List {
		if len(field.Names) == 0 {
			appendConstraintExpressionPositions(positions, field.Type, unconstrained)
		}
	}
}

func typeParameterConstraintPosition(expression ast.Expr) token.Pos {
	for {
		switch term := ast.Unparen(expression).(type) {
		case *ast.IndexExpr:
			expression = term.X
		case *ast.IndexListExpr:
			expression = term.X
		case *ast.SelectorExpr:
			return term.Sel.Pos()
		default:
			return term.Pos()
		}
	}
}

func reportEmptyInterface(pass *analysis.Pass, node ast.Node, constraintTerms map[token.Pos]bool) {
	switch node := node.(type) {
	case *ast.Ident:
		if denotesEmptyInterface(node, pass.TypesInfo) {
			reportDiagnostic(pass, node.Pos(), constraintTerms)
		}
	case *ast.InterfaceType:
		if len(node.Methods.List) == 0 {
			reportDiagnostic(pass, node.Interface, constraintTerms)
		}
	}
}

func denotesEmptyInterface(identifier *ast.Ident, typeInfo *types.Info) bool {
	typeName, isTypeName := typeInfo.Uses[identifier].(*types.TypeName)
	if !isTypeName {
		return false
	}

	typeOfName := types.Unalias(typeName.Type())
	if _, isTypeParameter := typeOfName.(*types.TypeParam); isTypeParameter {
		return false
	}

	underlyingType := typeOfName.Underlying()
	interfaceType, isInterface := underlyingType.(*types.Interface)
	return isInterface && interfaceType.Empty()
}

func reportDiagnostic(
	pass *analysis.Pass,
	position token.Pos,
	constraintTerms map[token.Pos]bool,
) {
	if unconstrained, isConstraintTerm := constraintTerms[position]; isConstraintTerm {
		message := redundantConstraintDiagnosticMessage
		if unconstrained {
			message = typeParameterDiagnosticMessage
		}
		pass.Reportf(position, "%s", message)
		return
	}
	pass.Reportf(position, valueDiagnosticMessage)
}

// importedInterfaces walks transitive imports because an external method contract
// can come from a package that the source does not import directly. Type identity
// and implementation checks keep the exception limited to required signatures.
func importedInterfaces(pkg *types.Package) []*types.Interface {
	var interfaces []*types.Interface
	seen := make(map[*types.Package]bool)
	pending := append([]*types.Package(nil), pkg.Imports()...)
	for len(pending) > 0 {
		imported := pending[len(pending)-1]
		pending = pending[:len(pending)-1]
		if seen[imported] {
			continue
		}
		seen[imported] = true
		pending = append(pending, imported.Imports()...)
		interfaces = append(interfaces, packageInterfaces(imported)...)
	}
	return interfaces
}

func packageInterfaces(pkg *types.Package) []*types.Interface {
	var interfaces []*types.Interface
	for _, name := range pkg.Scope().Names() {
		typeName, ok := pkg.Scope().Lookup(name).(*types.TypeName)
		if !ok {
			continue
		}
		iface, ok := typeName.Type().Underlying().(*types.Interface)
		if ok && iface.IsMethodSet() && iface.NumMethods() > 0 {
			interfaces = append(interfaces, iface)
		}
	}
	return interfaces
}

// externalSignaturePositions exempts only methods with identical external
// signatures whose receiver or pointer implements the full interface. Method
// bodies remain checked because the external contract does not require them.
func externalSignaturePositions(pass *analysis.Pass, file *ast.File, interfaces []*types.Interface) map[token.Pos]bool {
	positions := make(map[token.Pos]bool)
	for _, declaration := range file.Decls {
		method, ok := declaration.(*ast.FuncDecl)
		if !ok || method.Recv == nil {
			continue
		}
		function, _ := pass.TypesInfo.Defs[method.Name].(*types.Func)
		if !requiredExternalMethod(function, interfaces) {
			continue
		}
		for node := range ast.Preorder(method.Type) {
			positions[node.Pos()] = true
		}
	}
	return positions
}

func requiredExternalMethod(method *types.Func, interfaces []*types.Interface) bool {
	signature, _ := method.Type().(*types.Signature)
	receiver := signature.Recv().Type()
	for _, iface := range interfaces {
		required, _, _ := types.LookupFieldOrMethod(iface, false, method.Pkg(), method.Name())
		if required == nil || !types.Identical(signature, required.Type()) {
			continue
		}
		if types.Implements(receiver, iface) || types.Implements(types.NewPointer(receiver), iface) {
			return true
		}
	}
	return false
}
