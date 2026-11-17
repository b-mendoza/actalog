import type { TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES, TSESLint } from "@typescript-eslint/utils";

import {
  getConstDeclaratorInitializer,
  getConstInitializedDeclarator,
  getHttpPropertyName,
  getReferencedVariable,
  getRuntimeImportDeclaration,
  getStaticPropertyName,
  unwrapHttpExpression,
} from "./utilities.ts";

const APP_BINDINGS_MODULE =
  "#/shared/middlewares/app-bindings/app-bindings.mod";
const HTTP_METHODS = new Set(["get", "post", "put", "patch", "delete", "head"]);

type HttpBindingKind =
  | "app-bindings-module"
  | "bindings-getter"
  | "bindings"
  | "backend-client"
  | "ky-module"
  | "ky"
  | "factory-module"
  | "factory";

const HTTP_MEMBER_KINDS: Partial<
  Record<HttpBindingKind, Readonly<Record<string, HttpBindingKind>>>
> = {
  "app-bindings-module": { getAppBindings: "bindings-getter" },
  "ky-module": { default: "ky" },
  ky: { create: "factory", extend: "factory" },
};

const getHttpMemberKind = (
  objectKind: HttpBindingKind | null,
  property: string | null,
): HttpBindingKind | null => {
  if (objectKind == null || property == null) return null;
  if (objectKind === "bindings") return "backend-client";
  if (objectKind === "factory-module") return "factory";
  return HTTP_MEMBER_KINDS[objectKind]?.[property] ?? null;
};

const getHttpImportKind = (
  definition: TSESLint.Scope.Definition,
): HttpBindingKind | null => {
  const declaration = getRuntimeImportDeclaration(definition);
  if (declaration == null) return null;
  const moduleKind = getHttpImportModuleKind(declaration.source.value);
  const specifier = definition.node;
  if (specifier.type === AST_NODE_TYPES.ImportNamespaceSpecifier) {
    return moduleKind;
  }
  const member =
    specifier.type === AST_NODE_TYPES.ImportSpecifier
      ? specifier.imported
      : null;
  const name =
    member?.type === AST_NODE_TYPES.Identifier ? member.name : member?.value;
  return getHttpMemberKind(moduleKind, name ?? "default");
};

const getHttpImportModuleKind = (source: string): HttpBindingKind | null => {
  if (source === "ky") return "ky-module";
  if (source === APP_BINDINGS_MODULE) return "app-bindings-module";
  return source.startsWith("#/shared/libs/ky/") ? "factory-module" : null;
};

const getDestructuredHttpKind = ({
  definition,
  sourceCode,
  seen,
}: {
  definition: TSESLint.Scope.Definition;
  sourceCode: TSESLint.SourceCode;
  seen: Set<TSESLint.Scope.Variable>;
}): HttpBindingKind | null => {
  const declaration = getConstInitializedDeclarator(definition);
  if (
    definition.type !== TSESLint.Scope.DefinitionType.Variable ||
    declaration?.node.id.type !== AST_NODE_TYPES.ObjectPattern
  ) {
    return null;
  }
  const binding = definition.name;
  const property = binding.parent;
  if (
    property.type !== AST_NODE_TYPES.Property ||
    property.value !== binding ||
    property.parent !== declaration.node.id
  ) {
    return null;
  }
  return getHttpMemberKind(
    getHttpBindingKind(declaration.initializer, sourceCode, seen),
    getHttpPropertyName(property),
  );
};

const getHttpVariableKind = (
  variable: TSESLint.Scope.Variable,
  sourceCode: TSESLint.SourceCode,
  seen: Set<TSESLint.Scope.Variable>,
): HttpBindingKind | null => {
  for (const definition of variable.defs) {
    const imported = getHttpImportKind(definition);
    if (imported != null) return imported;
    const initializer = getConstDeclaratorInitializer(definition);
    if (initializer != null) {
      return getHttpBindingKind(initializer, sourceCode, seen);
    }
    const destructured = getDestructuredHttpKind({
      definition,
      sourceCode,
      seen,
    });
    if (destructured != null) return destructured;
  }
  return null;
};

// Follow local const aliases only. Cross-file and mutable data flow need type analysis.
export const getHttpBindingKind = (
  expression: TSESTree.Node,
  sourceCode: TSESLint.SourceCode,
  seen = new Set<TSESLint.Scope.Variable>(),
): HttpBindingKind | null => {
  const node = unwrapHttpExpression(expression);
  if (node.type === AST_NODE_TYPES.CallExpression) {
    return getHttpBindingKind(node.callee, sourceCode, seen) ===
      "bindings-getter"
      ? "bindings"
      : null;
  }
  if (node.type === AST_NODE_TYPES.MemberExpression) {
    return getHttpMemberKind(
      getHttpBindingKind(node.object, sourceCode, seen),
      getStaticPropertyName(node),
    );
  }
  if (node.type !== AST_NODE_TYPES.Identifier) return null;
  const variable = getReferencedVariable(node, sourceCode);
  if (variable == null || seen.has(variable)) return null;
  seen.add(variable);
  return getHttpVariableKind(variable, sourceCode, seen);
};

export const getHttpRequestKind = (
  node: TSESTree.CallExpression,
  sourceCode: TSESLint.SourceCode,
): "backend-client" | "ky" | null => {
  const callee = unwrapHttpExpression(node.callee);
  if (getHttpBindingKind(callee, sourceCode) === "ky") return "ky";
  if (callee.type !== AST_NODE_TYPES.MemberExpression) return null;
  const method = getStaticPropertyName(callee);
  if (method == null || !HTTP_METHODS.has(method)) return null;
  const kind = getHttpBindingKind(callee.object, sourceCode);
  return kind === "backend-client" || kind === "ky" ? kind : null;
};
