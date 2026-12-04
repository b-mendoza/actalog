// Package noemptyinterface reports empty interface types.
package noemptyinterface

import (
	"go/ast"
	"go/types"
	"sync"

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
	// Only a method signature with an empty interface needs a contract lookup.
	interfaces := sync.OnceValue(func() []*types.Interface {
		return append(importedInterfaces(pass.Pkg), referencedInterfaces(pass)...)
	})
	files, _ := pass.ResultOf[inspect.Analyzer].(*inspector.Inspector)
	for cursor := range files.Root().Preorder((*ast.Ident)(nil), (*ast.InterfaceType)(nil)) {
		if !isEmptyInterface(pass.TypesInfo, cursor.Node()) {
			continue
		}
		method := signatureMethod(pass.TypesInfo, cursor)
		if method == nil || !requiredExternalSignature(method, interfaces(), pass.TypesInfo) {
			pass.Reportf(cursor.Node().Pos(), diagnosticMessage)
		}
	}
	return nil, nil //nolint:nilnil // An analyzer without ResultType must return a nil result.
}

func signatureMethod(info *types.Info, cursor inspector.Cursor) *types.Func {
	for enclosing := range cursor.Enclosing((*ast.FuncDecl)(nil)) {
		decl, _ := enclosing.Node().(*ast.FuncDecl)
		pos := cursor.Node().Pos()
		// The external contract requires the signature but not the receiver declaration or body.
		if decl.Recv == nil || pos < decl.Type.Pos() || pos >= decl.Type.End() {
			return nil
		}
		method, _ := info.Defs[decl.Name].(*types.Func)
		return method
	}
	return nil
}

func isEmptyInterface(info *types.Info, node ast.Node) bool {
	switch node := node.(type) {
	case *ast.Ident:
		return denotesEmptyInterface(node, info)
	case *ast.InterfaceType:
		return len(node.Methods.List) == 0
	default:
		return false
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

// Referenced types include instances and anonymous API types that are not in
// package scopes. Inspect each such type once without walking imports again.
func referencedInterfaces(pass *analysis.Pass) []*types.Interface {
	collector := interfaceCollector{pkg: pass.Pkg, seen: make(map[types.Type]bool)}
	for identifier, object := range pass.TypesInfo.Uses {
		if object.Pkg() == nil || object.Pkg() == pass.Pkg {
			continue
		}
		collector.add(object.Type())
		if instance, ok := pass.TypesInfo.Instances[identifier]; ok {
			collector.add(instance.Type)
		}
	}
	return collector.interfaces
}

type interfaceCollector struct {
	pkg        *types.Package
	seen       map[types.Type]bool
	interfaces []*types.Interface
}

func (c *interfaceCollector) add(typ types.Type) {
	typ = types.Unalias(typ)
	if c.seen[typ] {
		return
	}
	c.seen[typ] = true

	switch typ := typ.Underlying().(type) {
	case *types.Interface:
		if isExternalInterface(typ, c.pkg) {
			c.interfaces = append(c.interfaces, typ)
		}
	case *types.Signature:
		c.addSignature(typ)
	case *types.Struct:
		c.addFields(typ)
	case *types.Map:
		c.add(typ.Key())
		c.add(typ.Elem())
	case interface{ Elem() types.Type }:
		c.add(typ.Elem())
	}
}

func (c *interfaceCollector) addSignature(signature *types.Signature) {
	for parameter := range signature.TypeParams().TypeParams() {
		c.add(parameter.Constraint())
	}
	for parameter := range signature.Params().Variables() {
		c.add(parameter.Type())
	}
	for result := range signature.Results().Variables() {
		c.add(result.Type())
	}
}

func (c *interfaceCollector) addFields(structure *types.Struct) {
	for field := range structure.Fields() {
		if field.Exported() {
			c.add(field.Type())
		}
	}
}

func isExternalInterface(iface *types.Interface, pkg *types.Package) bool {
	if !iface.IsMethodSet() || iface.NumMethods() == 0 {
		return false
	}
	// Instantiating an external function can substitute a locally declared interface.
	for method := range iface.Methods() {
		if method.Pkg() == pkg {
			return false
		}
	}
	return true
}

func requiredExternalSignature(method *types.Func, interfaces []*types.Interface, info *types.Info) bool {
	if requiredExternalMethod(method, interfaces) {
		return true
	}
	signature, _ := method.Type().(*types.Signature)
	if signature.RecvTypeParams().Len() == 0 {
		return false
	}
	// Expression types include receivers with inferred type arguments.
	receiver := namedReceiver(signature.Recv().Type()).Origin()
	for _, expression := range info.Types {
		if matchesReceiverInstance(expression.Type, receiver, method, interfaces) {
			return true
		}
	}
	return false
}

func matchesReceiverInstance(typ types.Type, receiver *types.Named, method *types.Func, interfaces []*types.Interface) bool {
	if tuple, ok := typ.(*types.Tuple); ok {
		return tupleHasReceiverInstance(tuple, receiver, method, interfaces)
	}
	instance := namedReceiver(typ)
	if instance == nil || instance.Origin() != receiver {
		return false
	}
	object, _, _ := types.LookupFieldOrMethod(instance, true, method.Pkg(), method.Name())
	concrete, ok := object.(*types.Func)
	return ok && concrete.Origin() == method && requiredExternalMethod(concrete, interfaces)
}

func tupleHasReceiverInstance(tuple *types.Tuple, receiver *types.Named, method *types.Func, interfaces []*types.Interface) bool {
	for result := range tuple.Variables() {
		if matchesReceiverInstance(result.Type(), receiver, method, interfaces) {
			return true
		}
	}
	return false
}

func namedReceiver(typ types.Type) *types.Named {
	typ = types.Unalias(typ)
	if pointer, ok := typ.(*types.Pointer); ok {
		typ = types.Unalias(pointer.Elem())
	}
	named, _ := typ.(*types.Named)
	return named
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
