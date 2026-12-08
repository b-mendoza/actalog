import type { TSESLint, TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import {
  constValue,
  getImportName,
  getReferencedVariable,
  getStaticPropertyName,
} from "./utilities.ts";

type Reference = TSESTree.Identifier | TSESTree.JSXIdentifier;

export const resolveBinding = <Kind extends string>(
  node: Reference,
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

export const getImportChain = (
  expression: TSESTree.Node,
  sourceCode: TSESLint.SourceCode,
) => {
  const seen = new Set<TSESLint.Scope.Variable>();
  const keys: Array<string | null> = [];
  let node = constValue(expression, sourceCode, seen);
  while (node.type === AST_NODE_TYPES.MemberExpression) {
    keys.push(getStaticPropertyName(node));
    node = constValue(node.object, sourceCode, seen);
  }
  const definitions =
    node.type === AST_NODE_TYPES.Identifier
      ? (getReferencedVariable(node, sourceCode)?.defs ?? [])
      : [];
  return { definitions, keys: keys.toReversed() };
};

export const importedName = (
  expression: TSESTree.Node,
  source: string,
  sourceCode: TSESLint.SourceCode,
): string | null => {
  const { definitions, keys } = getImportChain(expression, sourceCode);
  for (const definition of definitions) {
    let name = getImportName(definition, source);
    if (name == null) continue;
    for (const key of keys) {
      name = name === "*" ? key : null;
    }
    return name;
  }
  return null;
};
