import type { TSESLint, TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import type { RuleContext } from "./type-queries.ts";
import { getMemberName, isModuleExport } from "./type-queries.ts";
import {
  getConstDeclarator,
  getConstDeclaratorInitializer,
  getHttpPropertyName,
  getRawPropertyName,
  getReferencedVariable,
  getRuntimeImportDeclaration,
  getStaticPropertyName,
  isTestFile,
  toProjectPath,
  unwrapHttpExpression,
} from "./utilities.ts";

const APP_BINDINGS_MODULE =
  "#/shared/middlewares/app-bindings/app-bindings.mod";
const BINDINGS_GETTER = {
  moduleName: APP_BINDINGS_MODULE,
  exportName: "getAppBindings",
};
const HTTP_METHODS = new Set([
  "get",
  "post",
  "put",
  "patch",
  "delete",
  "head",
  "query",
]);

const API_ROUTE_PATH_PATTERN = /(?:^|\/)src\/routes\/api\/.*\.tsx?$/v;
const DOMAIN_SERVER_MODULE_PATH_PATTERN =
  /(?:^|\/)src\/.*\.mod\.server\.tsx?$/v;
const SERVER_FIXTURE_PATH_PATTERN = /(?:^|\/)fixtures\/.*server.*\.tsx?$/v;
const SHARED_DATABASE_SERVER_PATH_PATTERN =
  /(?:^|\/)src\/shared\/database\/.*\.server\.tsx?$/v;
const SHARED_MIDDLEWARE_PATH_PATTERN =
  /(?:^|\/)src\/shared\/middlewares\/.*\.tsx?$/v;

const isBackendRequestFile = (filename: string, cwd: string): boolean => {
  if (isTestFile(filename)) return false;
  const path = toProjectPath(filename, cwd);
  return (
    DOMAIN_SERVER_MODULE_PATH_PATTERN.test(path) ||
    SHARED_DATABASE_SERVER_PATH_PATTERN.test(path) ||
    API_ROUTE_PATH_PATTERN.test(path) ||
    SHARED_MIDDLEWARE_PATH_PATTERN.test(path) ||
    SERVER_FIXTURE_PATH_PATTERN.test(path)
  );
};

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
  bindings: { httpClient: "backend-client" },
  "ky-module": { default: "ky" },
  "factory-module": { createHttpClient: "factory" },
  ky: { create: "factory", extend: "factory" },
};

const getHttpMemberKind = (
  objectKind: HttpBindingKind | null,
  property: string | null,
): HttpBindingKind | null => {
  if (objectKind == null || property == null) return null;
  const members = HTTP_MEMBER_KINDS[objectKind];
  return members != null && Object.hasOwn(members, property)
    ? (members[property] ?? null)
    : null;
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
    const name =
      definition.node.type === AST_NODE_TYPES.ImportSpecifier
        ? getRawPropertyName(definition.node.imported, false)
        : "default";
    return getHttpMemberKind(moduleKind, name);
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

const getDirectBindingProperty = (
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

const getDestructuredHttpKind = (
  definition: TSESLint.Scope.Definition,
  context: RuleContext,
  seen: Set<TSESLint.Scope.Variable>,
): HttpBindingKind | null => {
  const declaration = getConstDeclarator(definition);
  if (declaration?.init == null) return null;
  const property = getDirectBindingProperty(definition.name, declaration.id);
  if (property == null) return null;
  const objectKind = getHttpBindingKind(declaration.init, context, seen);
  return readHttpProperty(objectKind, property, context);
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
    const destructured = getDestructuredHttpKind(definition, context, seen);
    if (destructured != null) return destructured;
  }
  return null;
};

const readHttpProperty = (
  objectKind: HttpBindingKind | null,
  node: TSESTree.MemberExpression | TSESTree.Property,
  context: RuleContext,
): HttpBindingKind | null => {
  const isMember = node.type === AST_NODE_TYPES.MemberExpression;
  if (objectKind === "other-module") {
    const key = isMember ? node.property : node.key;
    return isModuleExport(key, context, BINDINGS_GETTER)
      ? "bindings-getter"
      : null;
  }
  const name = isMember
    ? getStaticPropertyName(node)
    : getHttpPropertyName(node);
  return getHttpMemberKind(objectKind, name);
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
    const objectKind = getHttpBindingKind(node.object, context, seen);
    return readHttpProperty(objectKind, node, context);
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
  const directKind = getHttpBindingKind(callee, context);
  if (directKind === "backend-client" || directKind === "ky") {
    return directKind;
  }
  if (callee.type !== AST_NODE_TYPES.MemberExpression) return null;
  const method = getMemberName(callee, context);
  if (method == null || !HTTP_METHODS.has(method)) return null;
  const kind = getHttpBindingKind(callee.object, context);
  return kind === "backend-client" || kind === "ky" ? kind : null;
};

export const compactSource = (
  node: TSESTree.Node,
  sourceCode: TSESLint.SourceCode,
): string => sourceCode.getText(node).replaceAll(/\s+/gv, "");

export const backendRequestListener = <MessageId extends string>(
  context: Readonly<TSESLint.RuleContext<MessageId, []>>,
  messageId: MessageId,
  hasValidArguments: (
    requestArguments: TSESTree.CallExpression["arguments"],
  ) => boolean,
): TSESLint.RuleListener => {
  if (!isBackendRequestFile(context.filename, context.cwd)) return {};
  return {
    CallExpression(node) {
      if (
        getHttpRequestKind(node, context) !== "backend-client" ||
        hasValidArguments(node.arguments)
      ) {
        return;
      }
      context.report({
        node,
        messageId,
        data: { source: compactSource(node.callee, context.sourceCode) },
      });
    },
  };
};
