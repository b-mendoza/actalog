import type { TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES, ASTUtils, TSESLint } from "@typescript-eslint/utils";

import {
  getObjectKeyName,
  getStaticPropertyName,
  unwrapExpression,
} from "./utilities.ts";

const EMPTY_ITEM_COUNT = 0;

export const getReference = (
  node: TSESLint.Scope.Reference["identifier"],
  sourceCode: TSESLint.SourceCode,
): TSESLint.Scope.Reference | null => {
  // A type-only declaration can shadow the name without shadowing its value.
  // Switch discriminants can have their reference in an upper scope.
  let scope: TSESLint.Scope.Scope | null = sourceCode.getScope(node);
  while (scope != null) {
    const reference = scope.references.find(
      (candidate) => candidate.identifier === node,
    );
    if (reference != null) return reference;
    scope = scope.upper;
  }
  return null;
};

export const getReferencedVariable = (
  node: TSESLint.Scope.Reference["identifier"],
  sourceCode: TSESLint.SourceCode,
): TSESLint.Scope.Variable | null =>
  getReference(node, sourceCode)?.resolved ?? null;

export const resolveBinding = <Kind extends string>(
  node: TSESLint.Scope.Reference["identifier"],
  {
    sourceCode,
    seen,
  }: Readonly<{
    sourceCode: TSESLint.SourceCode;
    seen: Set<TSESLint.Scope.Variable>;
  }>,
  classify: (definition: TSESLint.Scope.Definition) => Kind | null | undefined,
): Kind | null => {
  const variable = getReferencedVariable(node, sourceCode);
  if (variable == null || seen.has(variable)) return null;
  seen.add(variable);
  for (const definition of variable.defs) {
    // Undefined continues the search. Null ends it without a match.
    const kind = classify(definition);
    if (kind !== undefined) return kind;
  }
  return null;
};

export const getDirectBindingProperty = (
  binding: TSESTree.Node,
  pattern: TSESTree.BindingName,
) => {
  const property = binding.parent;
  return pattern.type === AST_NODE_TYPES.ObjectPattern &&
    property?.type === AST_NODE_TYPES.Property &&
    property.value === binding &&
    property.parent === pattern
    ? property
    : null;
};

export const getConstDeclarator = (definition: TSESLint.Scope.Definition) =>
  definition.type === TSESLint.Scope.DefinitionType.Variable &&
  definition.parent.kind === "const"
    ? definition.node
    : null;

export const getConstDeclaratorInitializer = (
  definition: TSESLint.Scope.Definition,
): TSESTree.Expression | null => {
  const declaration = getConstDeclarator(definition);
  return declaration?.id.type === AST_NODE_TYPES.Identifier
    ? declaration.init
    : null;
};

export const getPatternPath = (
  identifier: TSESTree.Node,
  pattern: TSESTree.Node,
): readonly string[] | null => {
  if (identifier === pattern) return [];
  const { parent } = identifier;
  if (parent?.type !== AST_NODE_TYPES.Property || parent.value !== identifier) {
    return null;
  }
  const key = getObjectKeyName(parent);
  if (key == null || parent.parent.type !== AST_NODE_TYPES.ObjectPattern) {
    return null;
  }
  const path = getPatternPath(parent.parent, pattern);
  return path == null ? null : [...path, key];
};

export const firstParameterOwner = (definition: TSESLint.Scope.Definition) => {
  if (
    definition.type !== TSESLint.Scope.DefinitionType.Parameter ||
    !ASTUtils.isFunction(definition.node)
  ) {
    return null;
  }
  const [first] = definition.node.params;
  return first === definition.name ? definition.node : null;
};

const isUnshadowedIdentifier = (
  node: TSESTree.Node,
  name: string,
  sourceCode: TSESLint.SourceCode,
): boolean => {
  if (node.type !== AST_NODE_TYPES.Identifier || node.name !== name) {
    return false;
  }
  const variable = getReferencedVariable(node, sourceCode);
  return variable == null || variable.defs.length === EMPTY_ITEM_COUNT;
};

export const isGlobal = (
  expression: TSESTree.Node,
  name: string,
  sourceCode: TSESLint.SourceCode,
): boolean => {
  const node = unwrapExpression(expression);
  return (
    isUnshadowedIdentifier(node, name, sourceCode) ||
    (node.type === AST_NODE_TYPES.MemberExpression &&
      getStaticPropertyName(node) === name &&
      isGlobal(node.object, "globalThis", sourceCode))
  );
};

export const isClockRead = (
  node: TSESTree.MemberExpression,
  sourceCode: TSESLint.SourceCode,
): boolean =>
  getStaticPropertyName(node) === "now" &&
  (isGlobal(node.object, "Date", sourceCode) ||
    isGlobal(node.object, "performance", sourceCode));

export const constValue = (
  expression: TSESTree.Node,
  sourceCode: TSESLint.SourceCode,
  seen = new Set<TSESLint.Scope.Variable>(),
): TSESTree.Node => {
  const node = unwrapExpression(expression);
  if (node.type !== AST_NODE_TYPES.Identifier) return node;
  const variable = getReferencedVariable(node, sourceCode);
  if (variable == null || seen.has(variable)) return node;
  seen.add(variable);
  for (const definition of variable.defs) {
    const value = getConstDeclaratorInitializer(definition);
    if (value != null) return constValue(value, sourceCode, seen);
  }
  return node;
};
