// Package nopartialrecordassert reports partial membership checks on slices and arrays of records in tests.
package nopartialrecordassert

import (
	"go/ast"
	"go/printer"
	"go/token"
	"go/types"
	"slices"
	"strings"

	"golang.org/x/tools/go/analysis"
	"golang.org/x/tools/go/types/typeutil"
)

const diagnosticFormat = "compare the complete %s with %s, or with %s when its order is not deterministic; " +
	"a membership check on a %s of records misses an extra record, such as a false success log%s"

var checkedPackages = map[string]bool{
	"github.com/stretchr/testify/assert":  true,
	"github.com/stretchr/testify/require": true,
}

var membershipChecks = map[string]bool{
	"Contains":     true,
	"Containsf":    true,
	"NotContains":  true,
	"NotContainsf": true,
}

// The intersection of two distinct concrete types has no members. An empty
// type set satisfies every constraint; it does not have a collection shape.
var emptyTypeSet = types.NewInterfaceType(nil, []types.Type{types.Typ[types.Int], types.Typ[types.String]}).Complete()

type scopedCall struct {
	call  *ast.CallExpr
	owner ast.Node
}

type localAlias struct {
	target ast.Expr
	owner  ast.Node
}

// aliasIndex tracks direct initializers in one function. It drops an alias if
// any code writes to the variable or takes its address.
type aliasIndex map[types.Object]localAlias

// Analyzer reports testify Contains and NotContains checks on slices or arrays of structs in Go test files.
var Analyzer = &analysis.Analyzer{
	Name: "nopartialrecordassert",
	Doc:  "report testify Contains and NotContains checks on slices or arrays of structs in Go test files",
	Run:  run,
}

func run(pass *analysis.Pass) (any, error) {
	for _, file := range pass.Files {
		if !strings.HasSuffix(pass.Fset.File(file.FileStart).Name(), "_test.go") {
			continue
		}
		checkFile(pass, file)
	}

	return nil, nil //nolint:nilnil // An analyzer without ResultType must return a nil result.
}

func checkFile(pass *analysis.Pass, file *ast.File) {
	aliases := make(aliasIndex)
	var calls []scopedCall
	ast.PreorderStack(file, nil, func(node ast.Node, stack []ast.Node) bool {
		if call, isCall := node.(*ast.CallExpr); isCall {
			calls = append(calls, scopedCall{call: call, owner: enclosingFunction(stack)})
		} else {
			aliases.observe(pass.TypesInfo, node, stack)
		}
		return true
	})
	// Check calls after collecting writes, including writes in closures.
	for _, call := range calls {
		reportMembershipCheck(pass, call, aliases)
	}
}

func enclosingFunction(stack []ast.Node) ast.Node {
	for _, node := range slices.Backward(stack) {
		switch node.(type) {
		case *ast.FuncDecl, *ast.FuncLit:
			return node
		}
	}
	return nil
}

func (aliases aliasIndex) observe(info *types.Info, node ast.Node, stack []ast.Node) {
	switch expr := node.(type) {
	case *ast.AssignStmt:
		aliases.observeAssignment(info, expr, stack)
	case *ast.ValueSpec:
		if len(expr.Names) == len(expr.Values) {
			for i, name := range expr.Names {
				aliases.record(info, name, expr.Values[i], stack)
			}
		}
	case *ast.RangeStmt:
		aliases.forget(info, expr.Key)
		aliases.forget(info, expr.Value)
	case *ast.UnaryExpr:
		if expr.Op == token.AND {
			aliases.forget(info, expr.X)
		}
	}
}

func (aliases aliasIndex) observeAssignment(info *types.Info, assign *ast.AssignStmt, stack []ast.Node) {
	initializes := assign.Tok == token.DEFINE && len(assign.Lhs) == len(assign.Rhs)
	for i, lhs := range assign.Lhs {
		aliases.forget(info, lhs)
		if initializes {
			aliases.record(info, lhs, assign.Rhs[i], stack)
		}
	}
}

func (aliases aliasIndex) record(info *types.Info, lhs ast.Expr, rhs ast.Expr, stack []ast.Node) {
	name, isName := lhs.(*ast.Ident)
	if !isName || info.Defs[name] == nil {
		return
	}
	target := ast.Unparen(rhs)
	if !isMembershipCheck(referencedFunction(info, target)) {
		return
	}
	if owner := enclosingFunction(stack); owner != nil {
		aliases[info.Defs[name]] = localAlias{target: target, owner: owner}
	}
}

func (aliases aliasIndex) forget(info *types.Info, expr ast.Expr) {
	if name, isName := ast.Unparen(expr).(*ast.Ident); isName {
		delete(aliases, info.Uses[name])
	}
}

func referencedFunction(info *types.Info, expr ast.Expr) *types.Func {
	var name *ast.Ident
	switch expr := expr.(type) {
	case *ast.Ident:
		name = expr
	case *ast.SelectorExpr:
		name = expr.Sel
	}
	function, _ := info.Uses[name].(*types.Func)
	return function
}

func isMembershipCheck(function *types.Func) bool {
	return function != nil && function.Pkg() != nil && checkedPackages[function.Pkg().Path()] && membershipChecks[function.Name()]
}

func reportMembershipCheck(pass *analysis.Pass, scoped scopedCall, aliases aliasIndex) {
	call := scoped.call
	callee := ast.Unparen(call.Fun)
	object := typeutil.Callee(pass.TypesInfo, call)
	function, _ := object.(*types.Func)
	alias, isAlias := aliases[object]
	if isAlias && alias.owner == scoped.owner {
		callee = alias.target
		function = referencedFunction(pass.TypesInfo, callee)
	}
	if !isMembershipCheck(function) {
		return
	}
	containerIndex := 1
	if selection := methodSelection(pass.TypesInfo, callee); selection != nil && selection.Kind() == types.MethodVal {
		containerIndex = 0
	}
	container := argumentType(pass.TypesInfo, call, containerIndex)
	if collection := recordCollection(container); collection != "" {
		reportPartialCheck(pass, scoped.call, callee, collection)
	}
}

func methodSelection(info *types.Info, callee ast.Expr) *types.Selection {
	if selector, isSelector := callee.(*ast.SelectorExpr); isSelector {
		return info.Selections[selector]
	}
	return nil
}

func argumentType(info *types.Info, call *ast.CallExpr, index int) types.Type {
	if tuple := argumentTuple(info, call); tuple != nil && index < tuple.Len() {
		return tuple.At(index).Type()
	}
	if index < len(call.Args) {
		return info.TypeOf(call.Args[index])
	}
	return nil
}

func argumentTuple(info *types.Info, call *ast.CallExpr) *types.Tuple {
	if len(call.Args) != 1 {
		return nil
	}
	tuple, _ := info.TypeOf(call.Args[0]).(*types.Tuple)
	return tuple
}

func reportPartialCheck(pass *analysis.Pass, call *ast.CallExpr, callee ast.Expr, collection string) {
	methods := [2]string{"Equal", "ElementsMatch"}
	if strings.HasSuffix(referencedFunction(pass.TypesInfo, callee).Name(), "f") {
		methods = [2]string{"Equalf", "ElementsMatchf"}
	}
	qualifier := repairQualifier(pass, call, callee, methods)
	note := ""
	if callee != ast.Unparen(call.Fun) {
		note = "; if you keep an alias, bind the comparison where its receiver is in scope"
	}
	if argumentTuple(pass.TypesInfo, call) != nil {
		note += "; unpack the arguments before the comparison"
	}
	pass.Reportf(call.Pos(), diagnosticFormat, collection, qualifier+methods[0], qualifier+methods[1], collection, note)
}

func repairQualifier(pass *analysis.Pass, call *ast.CallExpr, callee ast.Expr, methods [2]string) string {
	// Keep assert or require as written. Switching to require could stop a
	// goroutine that does not own the test.
	selector, isSelector := callee.(*ast.SelectorExpr)
	if !isSelector {
		return ""
	}
	selection := pass.TypesInfo.Selections[selector]
	if selection == nil || resolvesRepairs(pass.TypesInfo, selector, methods) {
		return expressionText(pass, selector.X) + "."
	}
	path, accessible := embeddedPath(selection, pass.Pkg)
	if !accessible {
		return "the package-level Testify " + selection.Obj().Pkg().Name() + "."
	}
	if selection.Kind() == types.MethodExpr {
		return explicitReceiver(pass, call) + path
	}
	return expressionText(pass, selector.X) + path
}

func explicitReceiver(pass *analysis.Pass, call *ast.CallExpr) string {
	if argumentTuple(pass.TypesInfo, call) != nil {
		return "receiver"
	}
	if name, isName := ast.Unparen(call.Args[0]).(*ast.Ident); isName {
		return name.Name
	}
	return "(" + expressionText(pass, call.Args[0]) + ")"
}

func expressionText(pass *analysis.Pass, expr ast.Expr) string {
	var text strings.Builder
	// A strings.Builder never returns a write error.
	if err := printer.Fprint(&text, pass.Fset, expr); err != nil {
		return ""
	}
	return text.String()
}

func resolvesRepairs(info *types.Info, selector *ast.SelectorExpr, methods [2]string) bool {
	selection := info.Selections[selector]
	function, isFunction := selection.Obj().(*types.Func)
	if !isFunction {
		return false
	}
	for _, name := range methods {
		want, _, _ := types.LookupFieldOrMethod(function.Signature().Recv().Type(), false, function.Pkg(), name)
		got, _, _ := types.LookupFieldOrMethod(selection.Recv(), info.Types[selector.X].Addressable(), function.Pkg(), name)
		if got == nil || got != want {
			return false
		}
	}
	return true
}

func embeddedPath(selection *types.Selection, pkg *types.Package) (string, bool) {
	receiver := selection.Recv()
	visibleReceiver := receiver
	var path strings.Builder
	path.WriteByte('.')
	indices := selection.Index()
	fields := indices[:len(indices)-1]
	visibleDepth := 0
	for i, index := range fields {
		field := embeddedField(receiver, index)
		receiver = field.Type()
		// An exported field can be promoted through an inaccessible field.
		// Use it only when it resolves through the original selection path.
		found, steps, _ := types.LookupFieldOrMethod(visibleReceiver, false, pkg, field.Name())
		if found == field && slices.Equal(steps, fields[visibleDepth:i+1]) {
			path.WriteString(field.Name())
			path.WriteByte('.')
			visibleReceiver = receiver
			visibleDepth = i + 1
		}
	}
	return path.String(), visibleDepth == len(fields)
}

func embeddedField(receiver types.Type, index int) *types.Var {
	underlying := receiver.Underlying()
	if pointer, isPointer := underlying.(*types.Pointer); isPointer {
		underlying = pointer.Elem().Underlying()
	}
	// Each nonfinal selection index names an embedded struct field.
	return underlying.(*types.Struct).Field(index) //nolint:forcetypeassert // The selection guarantees a struct here.
}

func recordCollection(containerType types.Type) string {
	switch container := collectionShape(containerType).(type) {
	case *types.Slice:
		if isRecord(container.Elem()) {
			return "slice"
		}
	case *types.Array:
		if isRecord(container.Elem()) {
			return "array"
		}
	}
	return ""
}

func isRecord(element types.Type) bool {
	if pointer, isPointer := element.Underlying().(*types.Pointer); isPointer {
		element = pointer.Elem()
	}
	_, isStruct := element.Underlying().(*types.Struct)
	return isStruct
}

func collectionShape(container types.Type) types.Type {
	if container == nil {
		return nil
	}
	parameter, isParameter := container.(*types.TypeParam)
	if !isParameter {
		return container.Underlying()
	}
	if types.Satisfies(parameter, emptyTypeSet) {
		return nil
	}
	return constrainedCollection(parameter, parameter.Constraint())
}

func constrainedCollection(parameter *types.TypeParam, constraint types.Type) types.Type {
	switch shape := constraint.Underlying().(type) {
	case *types.Interface:
		return interfaceCollection(parameter, shape)
	case *types.Union:
		return unionCollection(parameter, shape)
	case *types.Slice, *types.Array:
		// Check the full constraint against ~shape. Looking at one term alone
		// would miss the effect of unions and intersecting constraints.
		term := types.NewUnion([]*types.Term{types.NewTerm(true, shape)})
		if types.Satisfies(parameter, types.NewInterfaceType(nil, []types.Type{term}).Complete()) {
			return shape
		}
	}
	return nil
}

func interfaceCollection(parameter *types.TypeParam, constraint *types.Interface) types.Type {
	for embedded := range constraint.EmbeddedTypes() {
		if core := constrainedCollection(parameter, embedded); core != nil {
			return core
		}
	}
	return nil
}

func unionCollection(parameter *types.TypeParam, union *types.Union) types.Type {
	for term := range union.Terms() {
		if core := constrainedCollection(parameter, term.Type()); core != nil {
			return core
		}
	}
	return nil
}
