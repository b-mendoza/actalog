import type { Definition, ESTree, SourceCode, Variable } from "@oxlint/plugins";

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

const getHttpImportKind = (definition: Definition): HttpBindingKind | null => {
  const declaration = getRuntimeImportDeclaration(definition);
  if (declaration == null) return null;
  const moduleKind = getHttpImportModuleKind(declaration.source.value);
  const specifier = definition.node;
  if (specifier.type === "ImportNamespaceSpecifier") return moduleKind;
  const member =
    specifier.type === "ImportSpecifier" ? specifier.imported : null;
  const name = member?.type === "Identifier" ? member.name : member?.value;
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
  definition: Definition;
  sourceCode: SourceCode;
  seen: Set<Variable>;
}): HttpBindingKind | null => {
  const declaration = getConstInitializedDeclarator(definition);
  if (
    definition.type !== "Variable" ||
    declaration?.node.id.type !== "ObjectPattern"
  ) {
    return null;
  }
  const binding = definition.name;
  const property = binding.parent;
  if (
    property.type !== "Property" ||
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
  variable: Variable,
  sourceCode: SourceCode,
  seen: Set<Variable>,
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
  expression: ESTree.Node,
  sourceCode: SourceCode,
  seen = new Set<Variable>(),
): HttpBindingKind | null => {
  const node = unwrapHttpExpression(expression);
  if (node.type === "CallExpression") {
    return getHttpBindingKind(node.callee, sourceCode, seen) ===
      "bindings-getter"
      ? "bindings"
      : null;
  }
  if (node.type === "MemberExpression") {
    return getHttpMemberKind(
      getHttpBindingKind(node.object, sourceCode, seen),
      getStaticPropertyName(node),
    );
  }
  if (node.type !== "Identifier") return null;
  const variable = getReferencedVariable(node, sourceCode);
  if (variable == null || seen.has(variable)) return null;
  seen.add(variable);
  return getHttpVariableKind(variable, sourceCode, seen);
};

export const getHttpRequestKind = (
  node: ESTree.CallExpression,
  sourceCode: SourceCode,
): "backend-client" | "ky" | null => {
  const callee = unwrapHttpExpression(node.callee);
  if (getHttpBindingKind(callee, sourceCode) === "ky") return "ky";
  if (callee.type !== "MemberExpression") return null;
  const method = getStaticPropertyName(callee);
  if (method == null || !HTTP_METHODS.has(method)) return null;
  const kind = getHttpBindingKind(callee.object, sourceCode);
  return kind === "backend-client" || kind === "ky" ? kind : null;
};
