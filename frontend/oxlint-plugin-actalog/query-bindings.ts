import type { TSESLint, TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import {
  getConstInitializedDeclarator,
  getPatternPath,
  getReferencedVariable,
  getRuntimeImportDeclaration,
  getStaticPropertyName,
  unwrapHttpExpression,
} from "./utilities.ts";

type QueryBindingKind =
  | "router-module"
  | "file-route-factory"
  | "root-route-factory"
  | "context-route-factory"
  | "route-options-factory"
  | "route"
  | "route-context"
  | "query-module"
  | "query-hook"
  | "query-client"
  | "query-provider"
  | "trpc-module"
  | "trpc-context"
  | "trpc-hook"
  | "trpc"
  | "trpc-provider"
  | "provider-module";

const QUERY_IMPORT_KINDS: Readonly<Record<string, QueryBindingKind>> = {
  "@tanstack/react-router": "router-module",
  "@tanstack/react-query": "query-module",
  "#/shared/libs/trpc/client/client-runtime.mod": "trpc-module",
  "#/shared/libs/trpc/client/client.mod": "provider-module",
};

const QUERY_MEMBER_KINDS: Partial<
  Record<QueryBindingKind, Readonly<Record<string, QueryBindingKind>>>
> = {
  "router-module": {
    createFileRoute: "file-route-factory",
    createRootRoute: "root-route-factory",
    createRootRouteWithContext: "context-route-factory",
  },
  route: { useRouteContext: "route-context" },
  "route-context": { queryClient: "query-client", trpc: "trpc" },
  "query-module": {
    useQueryClient: "query-hook",
    QueryClientProvider: "query-provider",
  },
  "trpc-module": { trpcContext: "trpc-context" },
  "trpc-context": { useTRPC: "trpc-hook", TRPCProvider: "trpc-provider" },
  "provider-module": { TRPCProvider: "trpc-provider" },
};

const getQueryMemberKind = (
  kind: QueryBindingKind | null,
  name: string | null,
): QueryBindingKind | null => {
  if (kind == null || name == null) return null;
  return QUERY_MEMBER_KINDS[kind]?.[name] ?? null;
};

const getQueryImportKind = (
  definition: TSESLint.Scope.Definition,
): QueryBindingKind | null => {
  const declaration = getRuntimeImportDeclaration(definition);
  if (declaration == null) return null;
  const kind = QUERY_IMPORT_KINDS[declaration.source.value] ?? null;
  const specifier = definition.node;
  if (specifier.type === AST_NODE_TYPES.ImportNamespaceSpecifier) return kind;
  if (specifier.type !== AST_NODE_TYPES.ImportSpecifier) return null;
  const { imported } = specifier;
  return getQueryMemberKind(
    kind,
    imported.type === AST_NODE_TYPES.Identifier
      ? imported.name
      : imported.value,
  );
};

const getQueryVariableKind = (
  definition: TSESLint.Scope.Definition,
  sourceCode: TSESLint.SourceCode,
  seen: Set<TSESLint.Scope.Variable>,
): QueryBindingKind | null => {
  const declaration = getConstInitializedDeclarator(definition);
  if (declaration == null) return null;
  const path = getPatternPath(definition.name, declaration.node.id);
  if (path == null) return null;
  let kind = getQueryBindingKind(declaration.initializer, sourceCode, seen);
  for (const key of path) {
    kind = getQueryMemberKind(kind, key);
  }
  return kind;
};

const QUERY_CALL_KINDS: Partial<Record<QueryBindingKind, QueryBindingKind>> = {
  "file-route-factory": "route-options-factory",
  "context-route-factory": "route-options-factory",
  "root-route-factory": "route",
  "route-options-factory": "route",
  "query-hook": "query-client",
  "trpc-hook": "trpc",
  "route-context": "route-context",
};

const getQueryReferenceKind = (
  node: Extract<TSESTree.Node, { type: "Identifier" | "JSXIdentifier" }>,
  sourceCode: TSESLint.SourceCode,
  seen: Set<TSESLint.Scope.Variable>,
): QueryBindingKind | null => {
  const variable = getReferencedVariable(node, sourceCode);
  if (variable == null || seen.has(variable)) return null;
  seen.add(variable);
  for (const definition of variable.defs) {
    const kind =
      getQueryImportKind(definition) ??
      getQueryVariableKind(definition, sourceCode, seen);
    if (kind != null) return kind;
  }
  return null;
};

const getQueryMemberBindingKind = (
  node: TSESTree.MemberExpression | TSESTree.JSXMemberExpression,
  sourceCode: TSESLint.SourceCode,
  seen: Set<TSESLint.Scope.Variable>,
): QueryBindingKind | null => {
  const kind = getQueryBindingKind(node.object, sourceCode, seen);
  const key =
    node.type === AST_NODE_TYPES.JSXMemberExpression
      ? node.property.name
      : getStaticPropertyName(node);
  return getQueryMemberKind(kind, key);
};

const getQueryCallBindingKind = (
  node: TSESTree.CallExpression,
  sourceCode: TSESLint.SourceCode,
  seen: Set<TSESLint.Scope.Variable>,
): QueryBindingKind | null => {
  const kind = getQueryBindingKind(node.callee, sourceCode, seen);
  return kind == null ? null : (QUERY_CALL_KINDS[kind] ?? null);
};

export const getQueryBindingKind = (
  expression: TSESTree.Node,
  sourceCode: TSESLint.SourceCode,
  seen = new Set<TSESLint.Scope.Variable>(),
): QueryBindingKind | null => {
  const node = unwrapHttpExpression(expression);
  if (node.type === AST_NODE_TYPES.CallExpression) {
    return getQueryCallBindingKind(node, sourceCode, seen);
  }
  if (
    node.type === AST_NODE_TYPES.MemberExpression ||
    node.type === AST_NODE_TYPES.JSXMemberExpression
  ) {
    return getQueryMemberBindingKind(node, sourceCode, seen);
  }
  if (
    node.type !== AST_NODE_TYPES.Identifier &&
    node.type !== AST_NODE_TYPES.JSXIdentifier
  ) {
    return null;
  }
  return getQueryReferenceKind(node, sourceCode, seen);
};
