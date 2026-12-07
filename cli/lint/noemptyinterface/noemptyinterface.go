// Package noemptyinterface reports empty interface types.
package noemptyinterface

import (
	"go/ast"
	"go/build"
	"go/token"
	"go/types"
	"os"
	"path/filepath"
	"strings"
	"sync"

	"golang.org/x/tools/go/analysis"
	"golang.org/x/tools/go/analysis/passes/inspect"
	"golang.org/x/tools/go/ast/inspector"
	"golang.org/x/tools/go/types/typeutil"
)

const diagnosticMessage = "replace the empty interface with a specific type or a constraint that names the accepted types or required methods; the empty interface accepts every value and hides the real contract"

// Analyzer reports empty interface types except in method signatures that a
// standard library interface requires or the allowlist permits.
var Analyzer = &analysis.Analyzer{
	Name:     "noemptyinterface",
	Doc:      "report empty interface types except in method signatures that a standard library interface requires or the allowlist permits",
	Requires: []*analysis.Analyzer{inspect.Analyzer},
	Run:      run,
}

// Each entry in allowedMethodSignatures needs an owner-approved reason.
var allowedMethodSignatures = []struct {
	name      string
	signature *types.Signature
	reason    string
}{
	{
		name: "As",
		signature: types.NewSignatureType(nil, nil, nil,
			types.NewTuple(types.NewVar(token.NoPos, nil, "", types.Universe.Lookup("any").Type())),
			types.NewTuple(types.NewVar(token.NoPos, nil, "", types.Typ[types.Bool])),
			false,
		),
		reason: "errors.As calls this method through an interface declared inside a function, so no package-level interface states the contract.",
	},
}

// A generic receiver must implement the interface for all type arguments.
// In the corpus only, a standard library package gets
// findings for contracts from packages with the same first path element, such
// as database/sql and database/sql/driver.
func run(pass *analysis.Pass) (any, error) {
	// Only a method signature with an empty interface needs a contract lookup.
	interfaces := sync.OnceValue(func() []*types.Interface { return standardInterfaces(pass.Pkg) })
	files, _ := pass.ResultOf[inspect.Analyzer].(*inspector.Inspector)
	for cursor := range files.Root().Preorder((*ast.Ident)(nil), (*ast.InterfaceType)(nil)) {
		if !isEmptyInterface(pass.TypesInfo, cursor.Node()) {
			continue
		}
		method := signatureMethod(pass.TypesInfo, cursor)
		if method != nil && (listedSignature(method) || requiredStandardSignature(method, interfaces())) {
			continue
		}
		pass.Reportf(cursor.Node().Pos(), diagnosticMessage)
	}
	return nil, nil //nolint:nilnil // An analyzer without ResultType must return a nil result.
}

func listedSignature(method *types.Func) bool {
	for _, allowed := range allowedMethodSignatures {
		if method.Name() == allowed.name && types.Identical(method.Type(), allowed.signature) {
			return true
		}
	}
	return false
}

func signatureMethod(info *types.Info, cursor inspector.Cursor) *types.Func {
	for enclosing := range cursor.Enclosing((*ast.FuncDecl)(nil)) {
		decl, _ := enclosing.Node().(*ast.FuncDecl)
		pos := cursor.Node().Pos()
		// The contract requires the signature but not the receiver declaration or body.
		if decl.Recv == nil || pos < decl.Type.Pos() || pos >= decl.Type.End() {
			return nil
		}
		method, _ := info.Defs[decl.Name].(*types.Func)
		return method
	}
	return nil
}

func isEmptyInterface(info *types.Info, node ast.Node) bool {
	if identifier, isIdent := node.(*ast.Ident); isIdent {
		return denotesEmptyInterface(identifier, info)
	}
	interfaceType, isInterface := node.(*ast.InterfaceType)
	return isInterface && len(interfaceType.Methods.List) == 0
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

func standardInterfaces(pkg *types.Package) []*types.Interface {
	own, _, _ := strings.Cut(pkg.Path(), "/")
	var interfaces []*types.Interface
	for _, imported := range typeutil.Dependencies(pkg.Imports()...) {
		first, _, _ := strings.Cut(imported.Path(), "/")
		if first == own || !isStandardPackage(imported.Path()) {
			continue
		}
		interfaces = append(interfaces, packageInterfaces(imported)...)
	}
	return interfaces
}

// Match the go command's standard-package check for the gc toolchain.
func isStandardPackage(path string) bool {
	entries, err := os.ReadDir(filepath.Join(build.Default.GOROOT, "src", path))
	if err != nil {
		return false
	}
	for _, entry := range entries {
		if strings.HasSuffix(entry.Name(), ".go") {
			return true
		}
	}
	return false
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

func requiredStandardSignature(method *types.Func, interfaces []*types.Interface) bool {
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
