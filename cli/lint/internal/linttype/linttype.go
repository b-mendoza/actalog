// Package linttype matches Go types in analyzer rules.
package linttype

import (
	"go/types"
	"iter"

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

// IsNamed reports whether valueType resolves to the named type in the given package.
func IsNamed(valueType types.Type, packagePath string, name string) bool {
	named, ok := exactType(valueType).(*types.Named)
	return ok && named.Obj().Pkg() != nil && named.Obj().Pkg().Path() == packagePath && named.Obj().Name() == name
}

// Dereference resolves an exact type and removes one pointer layer, if present.
func Dereference(valueType types.Type) types.Type {
	exact := exactType(valueType)
	if element := pointerElem(exact); element != nil {
		return element
	}
	return exact
}

// PointerElem returns the element of a pointer or defined pointer, or nil if none.
func PointerElem(valueType types.Type) types.Type {
	return pointerElem(exactType(valueType))
}

func pointerElem(valueType types.Type) types.Type {
	if valueType == nil {
		return nil
	}
	pointer, ok := valueType.Underlying().(*types.Pointer)
	if !ok {
		return nil
	}
	return pointer.Elem()
}

func exactType(valueType types.Type) types.Type {
	unaliased := types.Unalias(valueType)
	parameter, ok := unaliased.(*types.TypeParam)
	if !ok {
		return unaliased
	}
	constraint, ok := parameter.Constraint().Underlying().(*types.Interface)
	if !ok {
		return nil
	}
	return singletonType(constraint)
}

func singletonType(constraint *types.Interface) types.Type {
	var candidates []*types.Term
	var match types.Type
	seen := make(map[types.Type]struct{})
	for candidate := range exactTerms(constraint, seen) {
		candidates = append(candidates, types.NewTerm(false, candidate))
		if !types.Implements(candidate, constraint) {
			continue
		}
		if match != nil && !types.Identical(match, candidate) {
			return nil
		}
		match = candidate
	}
	if match != nil && coveredByFiniteTerms(constraint, match, candidates) {
		return match
	}
	return nil
}

func exactTerms(candidate types.Type, seen map[types.Type]struct{}) iter.Seq[types.Type] {
	return func(yield func(types.Type) bool) {
		yieldExactTerms(candidate, seen, yield)
	}
}

func yieldExactTerms(candidate types.Type, seen map[types.Type]struct{}, yield func(types.Type) bool) bool {
	candidate = types.Unalias(candidate)
	if _, visited := seen[candidate]; visited {
		return true
	}
	seen[candidate] = struct{}{}

	terms := constraintTerms(candidate)
	if terms == nil {
		return yield(candidate)
	}
	for term := range terms {
		if !yieldExactTerms(term, seen, yield) {
			return false
		}
	}
	return true
}

func constraintTerms(candidate types.Type) iter.Seq[types.Type] {
	switch underlying := candidate.Underlying().(type) {
	case *types.Interface:
		return underlying.EmbeddedTypes()
	case *types.Union:
		return exactUnionTerms(underlying)
	default:
		return nil
	}
}

func exactUnionTerms(union *types.Union) iter.Seq[types.Type] {
	return func(yield func(types.Type) bool) {
		for term := range union.Terms() {
			if !term.Tilde() && !yield(term.Type()) {
				return
			}
		}
	}
}

func coveredByFiniteTerms(constraint *types.Interface, match types.Type, candidates []*types.Term) bool {
	if subsetOf(constraint, match) {
		return true
	}
	// go/types ignores unions that exceed its term limit. Such a union cannot prove coverage.
	const maxUnionTerms = 100
	return len(candidates) <= maxUnionTerms && subsetOf(constraint, types.NewUnion(candidates))
}

func subsetOf(constraint *types.Interface, term types.Type) bool {
	return types.Implements(constraint, types.NewInterfaceType(nil, []types.Type{term}).Complete())
}
