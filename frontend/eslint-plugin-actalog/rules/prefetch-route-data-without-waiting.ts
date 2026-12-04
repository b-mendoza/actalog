import type { TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES, ASTUtils, TSESLint } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import { getQueryBindingKind } from "../query-bindings.ts";
import type { RuleContext } from "../type-queries.ts";
import { matchMemberFromModule } from "../type-queries.ts";
import {
  functionOwner,
  getConstDeclarator,
  getHttpPropertyName,
  getPatternPath,
  getReferencedVariable,
  getStaticPropertyName,
  isGlobal,
  isTransparentExpression,
  isWithin,
  unwrapHttpExpression,
} from "../utilities.ts";

const QUERY_METHODS = new Set([
  "query",
  "fetchQuery",
  "ensureQueryData",
  "prefetchQuery",
  "fetchInfiniteQuery",
  "ensureInfiniteQueryData",
  "prefetchInfiniteQuery",
]);

type Loader =
  | TSESTree.ArrowFunctionExpression
  | TSESTree.FunctionDeclaration
  | TSESTree.FunctionExpression;
interface ContextPathOptions {
  loader: Loader;
  sourceCode: TSESLint.SourceCode;
  seen: Set<TSESLint.Scope.Variable>;
}

const isRouteLoader = (
  loader: Loader,
  sourceCode: TSESLint.SourceCode,
): boolean => {
  const property = loader.parent;
  const options = property.parent;
  return (
    property.type === AST_NODE_TYPES.Property &&
    getHttpPropertyName(property) === "loader" &&
    options?.type === AST_NODE_TYPES.ObjectExpression &&
    options.parent.type === AST_NODE_TYPES.CallExpression &&
    getQueryBindingKind(options.parent, sourceCode) === "route"
  );
};

const QUERY_CLIENT = {
  moduleName: "@tanstack/react-query",
  exportNames: ["QueryClient"],
};

const getQueryLoader = (
  node: TSESTree.CallExpression,
  context: RuleContext,
): Loader | null => {
  const { sourceCode } = context;
  const callee = unwrapHttpExpression(node.callee);
  if (
    callee.type !== AST_NODE_TYPES.MemberExpression ||
    !QUERY_METHODS.has(getStaticPropertyName(callee) ?? "")
  ) {
    return null;
  }
  const loader = functionOwner(node);
  if (!ASTUtils.isFunction(loader) || !isRouteLoader(loader, sourceCode)) {
    return null;
  }
  const path = getContextPath(callee.object, {
    loader,
    sourceCode,
    seen: new Set(),
  });
  if (path !== "input.context.queryClient") return null;
  return matchMemberFromModule(callee, context, QUERY_CLIENT) === "no-match"
    ? null
    : loader;
};

const appendPath = (
  source: string | null,
  keys: readonly string[] | null,
): string | null =>
  source == null || keys == null ? null : [source, ...keys].join(".");

const getContextPath = (
  expression: TSESTree.Node,
  options: ContextPathOptions,
): string | null => {
  const node = unwrapHttpExpression(expression);
  if (node.type === AST_NODE_TYPES.MemberExpression) {
    const source = getContextPath(node.object, options);
    const key = getStaticPropertyName(node);
    return key == null ? null : appendPath(source, [key]);
  }
  if (node.type !== AST_NODE_TYPES.Identifier) return null;
  const variable = getReferencedVariable(node, options.sourceCode);
  if (variable == null || options.seen.has(variable)) return null;
  options.seen.add(variable);
  for (const definition of variable.defs) {
    const path = getDefinitionPath(definition, options);
    if (path != null) return path;
  }
  return null;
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

const getOuterExpression = (
  node: TSESTree.CallExpression,
): TSESTree.Expression => {
  let expression: TSESTree.Expression = node;
  let { parent } = expression;
  // Keep angle-bracket assertions opaque, as unwrapHttpExpression does.
  while (
    isTransparentExpression(parent) &&
    parent.type !== AST_NODE_TYPES.TSTypeAssertion
  ) {
    expression = parent;
    ({ parent } = expression);
  }
  return expression;
};

const hasRejectionHandler = (
  node: TSESTree.CallExpression,
  sourceCode: TSESLint.SourceCode,
): boolean => {
  if (getStaticPropertyName(node.callee) !== "catch") return false;
  const [handler] = node.arguments;
  if (handler == null) return false;
  const expression = unwrapHttpExpression(handler);
  if (expression.type === AST_NODE_TYPES.Literal && expression.value == null) {
    return false;
  }
  return !isGlobal(expression, "undefined", sourceCode);
};

const isWaitedExpression = (
  expression: TSESTree.Expression,
  loader: Loader,
): boolean =>
  expression.parent.type === AST_NODE_TYPES.AwaitExpression ||
  expression.parent.type === AST_NODE_TYPES.ReturnStatement ||
  (loader.type === AST_NODE_TYPES.ArrowFunctionExpression &&
    loader.body === expression);

const isNeededByLaterQuery = (
  expression: TSESTree.Expression,
  loader: Loader,
  context: RuleContext,
): boolean => {
  const { sourceCode } = context;
  const awaited = expression.parent;
  if (awaited.type !== AST_NODE_TYPES.AwaitExpression) return false;
  const declaration = awaited.parent;
  if (
    declaration.type !== AST_NODE_TYPES.VariableDeclarator ||
    declaration.id.type !== AST_NODE_TYPES.Identifier ||
    declaration.parent.kind !== "const"
  ) {
    return false;
  }
  const [variable] = sourceCode.getDeclaredVariables(declaration);
  const [, queryEnd] = expression.range;
  return (
    variable?.references.some(
      (reference) =>
        reference.isRead() &&
        sourceCode.getAncestors(reference.identifier).some((ancestor) => {
          const [start] = ancestor.range;
          return (
            ancestor.type === AST_NODE_TYPES.CallExpression &&
            start > queryEnd &&
            ancestor.arguments.some((argument) =>
              isWithin(reference.identifier, argument),
            ) &&
            getQueryLoader(ancestor, context) === loader
          );
        }),
    ) ?? false
  );
};

const getPromiseChain = (
  call: TSESTree.CallExpression,
  sourceCode: TSESLint.SourceCode,
) => {
  let expression = getOuterExpression(call);
  let hasCatch = false;
  while (
    expression.parent.type === AST_NODE_TYPES.MemberExpression &&
    expression.parent.object === expression
  ) {
    const member = expression.parent;
    const chained = member.parent;
    if (
      chained.type !== AST_NODE_TYPES.CallExpression ||
      chained.callee !== member
    ) {
      break;
    }
    hasCatch ||= hasRejectionHandler(chained, sourceCode);
    expression = getOuterExpression(chained);
  }
  return { expression, hasCatch };
};

const getPromiseUse = (
  call: TSESTree.CallExpression,
  loader: Loader,
  context: RuleContext,
): "wait" | "uncaught" | null => {
  const { expression, hasCatch } = getPromiseChain(call, context.sourceCode);
  const { parent } = expression;
  if (isNeededByLaterQuery(expression, loader, context)) return null;
  if (isWaitedExpression(expression, loader)) return "wait";
  return !hasCatch &&
    parent.type === AST_NODE_TYPES.UnaryExpression &&
    parent.operator === "void"
    ? "uncaught"
    : null;
};

export default defineRule({
  meta: {
    docs: {
      description:
        "Start route queries without waiting and handle discarded query errors.",
    },
    messages: {
      wait: "`{{ reference }}` waits for route query data. Start it without waiting: `void {{ reference }}.catch(() => null)`. Do not return the query promise. Await a route query only when a later optional route query needs its result: assign the result to a `const` and pass it to that later query.",
      uncaught:
        "`{{ reference }}` drops a route query promise without an error handler. Use `void {{ reference }}.catch(() => null)`.",
    },
  },
  create(context) {
    const { sourceCode } = context;
    return {
      CallExpression(node) {
        const loader = getQueryLoader(node, context);
        if (loader == null) return;
        const messageId = getPromiseUse(node, loader, context);
        if (messageId == null) return;
        context.report({
          node,
          messageId,
          data: { reference: sourceCode.getText(node) },
        });
      },
    };
  },
});
