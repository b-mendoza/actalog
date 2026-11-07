// Package noemptyinterface reports empty interface types.
package noemptyinterface

import (
	"go/ast"
	"go/types"

	"golang.org/x/tools/go/analysis"
	"golang.org/x/tools/go/analysis/passes/inspect"
	"golang.org/x/tools/go/ast/inspector"
	"golang.org/x/tools/go/types/typeutil"
)

const diagnosticMessage = "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"

// Analyzer reports empty interfaces outside required external method signatures.
var Analyzer = &analysis.Analyzer{
	Name:     "noemptyinterface",
	Doc:      "report empty interface types except in signatures required by implemented external interfaces",
	Requires: []*analysis.Analyzer{inspect.Analyzer},
	Run:      run,
}

func run(pass *analysis.Pass) (any, error) {
	interfaces := importedInterfaces(pass.Pkg)
	files, _ := pass.ResultOf[inspect.Analyzer].(*inspector.Inspector)
	files.Root().Inspect([]ast.Node{(*ast.FuncType)(nil), (*ast.Ident)(nil), (*ast.InterfaceType)(nil)}, func(cursor inspector.Cursor) bool {
		if _, isFunctionType := cursor.Node().(*ast.FuncType); isFunctionType {
			if method, isMethod := cursor.Parent().Node().(*ast.FuncDecl); isMethod && method.Recv != nil {
				function, _ := pass.TypesInfo.Defs[method.Name].(*types.Func)
				// Only the signature is required by the external contract, not the body.
				return !requiredExternalMethod(function, interfaces)
			}
		}
		reportEmptyInterface(pass, cursor.Node())
		return true
	})

	return nil, nil //nolint:nilnil // An analyzer without ResultType must return a nil result.
}

func reportEmptyInterface(pass *analysis.Pass, node ast.Node) {
	switch node := node.(type) {
	case *ast.Ident:
		if denotesEmptyInterface(node, pass.TypesInfo) {
			pass.Reportf(node.Pos(), diagnosticMessage)
		}
	case *ast.InterfaceType:
		if len(node.Methods.List) == 0 {
			pass.Reportf(node.Interface, diagnosticMessage)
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

// importedInterfaces walks transitive imports because an external method contract
// can come from a package that the source does not import directly. Type identity
// and implementation checks keep the exception limited to required signatures.
func importedInterfaces(pkg *types.Package) []*types.Interface {
	var interfaces []*types.Interface
	for _, imported := range typeutil.Dependencies(pkg.Imports()...) {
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
