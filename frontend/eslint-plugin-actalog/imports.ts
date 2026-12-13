import type { TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES, TSESLint } from "@typescript-eslint/utils";

import { constValue, getReferencedVariable } from "./binding-resolution.ts";
import { getRawPropertyName, getStaticPropertyName } from "./utilities.ts";

export const getRuntimeImportDeclaration = (
  definition: TSESLint.Scope.Definition,
): TSESTree.ImportDeclaration | null => {
  if (definition.type !== TSESLint.Scope.DefinitionType.ImportBinding) {
    return null;
  }
  const declaration = definition.parent;
  return declaration.type !== AST_NODE_TYPES.ImportDeclaration ||
    declaration.importKind === "type" ||
    (definition.node.type === AST_NODE_TYPES.ImportSpecifier &&
      definition.node.importKind === "type")
    ? null
    : declaration;
};

export const getImportName = (
  definition: TSESLint.Scope.Definition,
  source: string,
) => {
  const declaration = getRuntimeImportDeclaration(definition);
  if (declaration?.source.value !== source) return null;
  if (definition.node.type === AST_NODE_TYPES.ImportNamespaceSpecifier) {
    return "*";
  }
  return definition.node.type === AST_NODE_TYPES.ImportSpecifier
    ? getRawPropertyName(definition.node.imported, false)
    : null;
};

export const getRuntimeNamespaceSource = (
  node: TSESTree.Node,
  sourceCode: TSESLint.SourceCode,
  sources?: ReadonlySet<string>,
): string | null => {
  if (node.type !== AST_NODE_TYPES.Identifier) return null;
  const variable = getReferencedVariable(node, sourceCode);
  if (variable == null) return null;
  for (const definition of variable.defs) {
    if (definition.node.type !== AST_NODE_TYPES.ImportNamespaceSpecifier) {
      continue;
    }
    const declaration = getRuntimeImportDeclaration(definition);
    if (
      declaration != null &&
      (sources == null || sources.has(declaration.source.value))
    ) {
      return declaration.source.value;
    }
  }
  return null;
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
