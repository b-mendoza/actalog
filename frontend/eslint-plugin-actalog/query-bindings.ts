import type { TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES, TSESLint } from "@typescript-eslint/utils";

import {
  getConstDeclarator,
  getPatternPath,
  resolveBinding,
} from "./binding-resolution.ts";
import { getRuntimeImportDeclaration } from "./imports.ts";
import {
  getRawPropertyName,
  getStaticPropertyName,
  unwrapHttpExpression,
} from "./utilities.ts";

type QueryBindingKind =
  | "router-module"
  | "curried-factory"
  | "options-factory"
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
    createFileRoute: "curried-factory",
    createRootRoute: "options-factory",
    createRootRouteWithContext: "curried-factory",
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
  return kind == null || name == null
    ? null
    : (QUERY_MEMBER_KINDS[kind]?.[name] ?? null);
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
  return getQueryMemberKind(
    kind,
    getRawPropertyName(specifier.imported, false),
  );
};

const getQueryVariableKind = (
  definition: TSESLint.Scope.Definition,
  sourceCode: TSESLint.SourceCode,
  seen: Set<TSESLint.Scope.Variable>,
): QueryBindingKind | null => {
  const declaration = getConstDeclarator(definition);
  if (declaration?.init == null) return null;
  const path = getPatternPath(definition.name, declaration.id);
  if (path == null) return null;
  let kind = getQueryBindingKind(declaration.init, sourceCode, seen);
  for (const key of path) {
    kind = getQueryMemberKind(kind, key);
  }
  return kind;
};

const QUERY_CALL_KINDS: Partial<Record<QueryBindingKind, QueryBindingKind>> = {
  "curried-factory": "options-factory",
  "options-factory": "route",
  "query-hook": "query-client",
  "trpc-hook": "trpc",
  "route-context": "route-context",
};

export const getQueryBindingKind = (
  expression: TSESTree.Node,
  sourceCode: TSESLint.SourceCode,
  seen = new Set<TSESLint.Scope.Variable>(),
): QueryBindingKind | null => {
  const node = unwrapHttpExpression(expression);
  switch (node.type) {
    case AST_NODE_TYPES.CallExpression: {
      const kind = getQueryBindingKind(node.callee, sourceCode, seen);
      return kind == null ? null : (QUERY_CALL_KINDS[kind] ?? null);
    }
    case AST_NODE_TYPES.MemberExpression:
    case AST_NODE_TYPES.JSXMemberExpression: {
      const kind = getQueryBindingKind(node.object, sourceCode, seen);
      const key =
        node.type === AST_NODE_TYPES.JSXMemberExpression
          ? node.property.name
          : getStaticPropertyName(node);
      return getQueryMemberKind(kind, key);
    }
    case AST_NODE_TYPES.Identifier:
    case AST_NODE_TYPES.JSXIdentifier: {
      return resolveBinding(
        node,
        { sourceCode, seen },
        (definition) =>
          getQueryImportKind(definition) ??
          getQueryVariableKind(definition, sourceCode, seen) ??
          undefined,
      );
    }
    default: {
      return null;
    }
  }
};

export type Loader =
  | TSESTree.ArrowFunctionExpression
  | TSESTree.FunctionDeclaration
  | TSESTree.FunctionExpression;

interface ContextPathOptions {
  loader: Loader;
  sourceCode: TSESLint.SourceCode;
  seen: Set<TSESLint.Scope.Variable>;
}

const appendPath = (
  source: string | null,
  keys: readonly string[] | null,
): string | null =>
  source == null || keys == null ? null : [source, ...keys].join(".");

export const getContextPath = (
  expression: TSESTree.Node,
  options: ContextPathOptions,
): string | null => {
  const node = unwrapHttpExpression(expression);
  if (node.type === AST_NODE_TYPES.MemberExpression) {
    const source = getContextPath(node.object, options);
    const key = getStaticPropertyName(node);
    return key == null ? null : appendPath(source, [key]);
  }
  return node.type === AST_NODE_TYPES.Identifier
    ? resolveBinding(
        node,
        options,
        (definition) => getDefinitionPath(definition, options) ?? undefined,
      )
    : null;
};

const getDefinitionPath = (
  definition: TSESLint.Scope.Definition,
  options: ContextPathOptions,
): string | null => {
  if (
    definition.type === TSESLint.Scope.DefinitionType.Parameter &&
    definition.node === options.loader
  ) {
    const [parameter] = options.loader.params;
    return parameter == null
      ? null
      : appendPath("input", getPatternPath(definition.name, parameter));
  }
  const declaration = getConstDeclarator(definition);
  if (declaration?.init == null) return null;
  const source = getContextPath(declaration.init, options);
  return appendPath(source, getPatternPath(definition.name, declaration.id));
};
