import type { TSESLint, TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import type { RuleContext } from "./type-queries.ts";
import { isModuleExport } from "./type-queries.ts";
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
const BINDINGS_GETTER = {
  moduleName: APP_BINDINGS_MODULE,
  exportName: "getAppBindings",
};
const HTTP_METHODS = new Set(["get", "post", "put", "patch", "delete", "head"]);

type HttpBindingKind =
  | "other-module"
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

const getImportedName = (
  specifier: TSESLint.Scope.Definition["node"],
): string => {
  const member =
    specifier.type === AST_NODE_TYPES.ImportSpecifier
      ? specifier.imported
      : null;
  const name =
    member?.type === AST_NODE_TYPES.Identifier ? member.name : member?.value;
  return name ?? "default";
};

// An import from another module can be a re-export of the bindings getter.
// Only TypeScript symbols can resolve it.
const getHttpImportKind = (
  definition: TSESLint.Scope.Definition,
  context: RuleContext,
): HttpBindingKind | null => {
  const declaration = getRuntimeImportDeclaration(definition);
  if (declaration == null) return null;
  const moduleKind = getHttpImportModuleKind(declaration.source.value);
  if (definition.node.type === AST_NODE_TYPES.ImportNamespaceSpecifier) {
    return moduleKind ?? "other-module";
  }
  if (moduleKind != null) {
    return getHttpMemberKind(moduleKind, getImportedName(definition.node));
  }
  return isModuleExport(definition.name, context, BINDINGS_GETTER)
    ? "bindings-getter"
    : null;
};

const getHttpImportModuleKind = (source: string): HttpBindingKind | null => {
  if (source === "ky") return "ky-module";
  if (source === APP_BINDINGS_MODULE) return "app-bindings-module";
  return source.startsWith("#/shared/libs/ky/") ? "factory-module" : null;
};

const getDestructuredHttpKind = ({
  definition,
  context,
  seen,
}: {
  definition: TSESLint.Scope.Definition;
  context: RuleContext;
  seen: Set<TSESLint.Scope.Variable>;
}): HttpBindingKind | null => {
  const declaration = getConstInitializedDeclarator(definition);
  if (declaration?.node.id.type !== AST_NODE_TYPES.ObjectPattern) {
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
  const objectKind = getHttpBindingKind(declaration.initializer, context, seen);
  if (objectKind === "other-module") {
    return isModuleExport(property.key, context, BINDINGS_GETTER)
      ? "bindings-getter"
      : null;
  }
  return getHttpMemberKind(objectKind, getHttpPropertyName(property));
};

const getHttpVariableKind = (
  variable: TSESLint.Scope.Variable,
  context: RuleContext,
  seen: Set<TSESLint.Scope.Variable>,
): HttpBindingKind | null => {
  for (const definition of variable.defs) {
    const imported = getHttpImportKind(definition, context);
    if (imported != null) return imported;
    const initializer = getConstDeclaratorInitializer(definition);
    if (initializer != null) {
      return getHttpBindingKind(initializer, context, seen);
    }
    const destructured = getDestructuredHttpKind({
      definition,
      context,
      seen,
    });
    if (destructured != null) return destructured;
  }
  return null;
};

const getHttpMemberExpressionKind = (
  node: TSESTree.MemberExpression,
  context: RuleContext,
  seen: Set<TSESLint.Scope.Variable>,
): HttpBindingKind | null => {
  const objectKind = getHttpBindingKind(node.object, context, seen);
  if (objectKind !== "other-module") {
    return getHttpMemberKind(objectKind, getStaticPropertyName(node));
  }
  return isModuleExport(node.property, context, BINDINGS_GETTER)
    ? "bindings-getter"
    : null;
};

// Follow local const aliases only. Cross-file and mutable data flow need type analysis.
export const getHttpBindingKind = (
  expression: TSESTree.Node,
  context: RuleContext,
  seen = new Set<TSESLint.Scope.Variable>(),
): HttpBindingKind | null => {
  const node = unwrapHttpExpression(expression);
  if (node.type === AST_NODE_TYPES.CallExpression) {
    return getHttpBindingKind(node.callee, context, seen) === "bindings-getter"
      ? "bindings"
      : null;
  }
  if (node.type === AST_NODE_TYPES.MemberExpression) {
    return getHttpMemberExpressionKind(node, context, seen);
  }
  if (node.type !== AST_NODE_TYPES.Identifier) return null;
  const variable = getReferencedVariable(node, context.sourceCode);
  if (variable == null || seen.has(variable)) return null;
  seen.add(variable);
  return getHttpVariableKind(variable, context, seen);
};

export const getHttpRequestKind = (
  node: TSESTree.CallExpression,
  context: RuleContext,
): "backend-client" | "ky" | null => {
  const callee = unwrapHttpExpression(node.callee);
  if (getHttpBindingKind(callee, context) === "ky") return "ky";
  if (callee.type !== AST_NODE_TYPES.MemberExpression) return null;
  const method = getStaticPropertyName(callee);
  if (method == null || !HTTP_METHODS.has(method)) return null;
  const kind = getHttpBindingKind(callee.object, context);
  return kind === "backend-client" || kind === "ky" ? kind : null;
};
