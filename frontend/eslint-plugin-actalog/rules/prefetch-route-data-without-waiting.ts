import type { TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES, TSESLint } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import { getQueryBindingKind } from "../query-bindings.ts";
import {
  getConstInitializedDeclarator,
  getHttpPropertyName,
  getPatternPath,
  getReferencedVariable,
  getStaticPropertyName,
  isFunction,
  isTransparentExpression,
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
const EMPTY_DEFINITION_COUNT = 0;

const getQueryLoader = (
  node: TSESTree.CallExpression,
  sourceCode: TSESLint.SourceCode,
): Loader | null => {
  const callee = unwrapHttpExpression(node.callee);
  if (
    callee.type !== AST_NODE_TYPES.MemberExpression ||
    !QUERY_METHODS.has(getStaticPropertyName(callee) ?? "")
  ) {
    return null;
  }
  for (
    let owner: TSESTree.Node | undefined = node.parent;
    owner != null;
    owner = owner.parent
  ) {
    if (!isFunction(owner)) continue;
    const loader = getRouteLoader(owner, sourceCode);
    return loader != null &&
      getContextPath(callee.object, {
        loader,
        sourceCode,
        seen: new Set<TSESLint.Scope.Variable>(),
      }) === "input.context.queryClient"
      ? loader
      : null;
  }
  return null;
};

const getRouteLoader = (
  owner: Loader,
  sourceCode: TSESLint.SourceCode,
): Loader | null => {
  const property = owner.parent;
  if (
    property.type !== AST_NODE_TYPES.Property ||
    getHttpPropertyName(property) !== "loader"
  ) {
    return null;
  }
  const options = property.parent;
  if (
    options.type !== AST_NODE_TYPES.ObjectExpression ||
    options.parent.type !== AST_NODE_TYPES.CallExpression
  ) {
    return null;
  }
  return getQueryBindingKind(options.parent, sourceCode) === "route"
    ? owner
    : null;
};

const getDefinitionPath = (
  definition: TSESLint.Scope.Definition,
  options: ContextPathOptions,
): string | null => {
  const [parameter] = options.loader.params;
  if (
    parameter != null &&
    definition.type === TSESLint.Scope.DefinitionType.Parameter &&
    definition.node === options.loader
  ) {
    const path = getPatternPath(definition.name, parameter);
    return path == null ? null : ["input", ...path].join(".");
  }
  const declaration = getConstInitializedDeclarator(definition);
  if (declaration == null) return null;
  const path = getPatternPath(definition.name, declaration.node.id);
  const source = getContextPath(declaration.initializer, options);
  return path == null || source == null ? null : [source, ...path].join(".");
};

const getContextReferencePath = (
  node: Extract<TSESTree.Node, { type: "Identifier" }>,
  options: ContextPathOptions,
): string | null => {
  const variable = getReferencedVariable(node, options.sourceCode);
  if (variable == null || options.seen.has(variable)) return null;
  options.seen.add(variable);
  for (const definition of variable.defs) {
    const path = getDefinitionPath(definition, options);
    if (path != null) return path;
  }
  return null;
};

const getContextPath = (
  expression: TSESTree.Node,
  options: ContextPathOptions,
): string | null => {
  const node = unwrapHttpExpression(expression);
  if (node.type === AST_NODE_TYPES.MemberExpression) {
    const source = getContextPath(node.object, options);
    const key = getStaticPropertyName(node);
    return source == null || key == null ? null : `${source}.${key}`;
  }
  return node.type === AST_NODE_TYPES.Identifier
    ? getContextReferencePath(node, options)
    : null;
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

const getChainedCall = (
  node: TSESTree.Expression,
): TSESTree.CallExpression | null => {
  const { parent } = node;
  if (
    parent.type !== AST_NODE_TYPES.MemberExpression ||
    parent.object !== node
  ) {
    return null;
  }
  return parent.parent.type === AST_NODE_TYPES.CallExpression &&
    parent.parent.callee === parent
    ? parent.parent
    : null;
};

const isGlobalUndefined = (
  node: Extract<TSESTree.Node, { type: "Identifier" }>,
  sourceCode: TSESLint.SourceCode,
): boolean =>
  node.name === "undefined" &&
  (getReferencedVariable(node, sourceCode)?.defs.length ??
    EMPTY_DEFINITION_COUNT) === EMPTY_DEFINITION_COUNT;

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
  return (
    expression.type !== AST_NODE_TYPES.Identifier ||
    !isGlobalUndefined(expression, sourceCode)
  );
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
  sourceCode: TSESLint.SourceCode,
): boolean => {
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
    variable?.references.some((reference) => {
      if (!reference.isRead()) return false;
      let child: TSESTree.Node = reference.identifier;
      let { parent }: { parent: TSESTree.Node | undefined } = child;
      while (parent != null && parent !== loader) {
        const argumentNode = child;
        const [parentStart] = parent.range;
        if (
          parent.type === AST_NODE_TYPES.CallExpression &&
          parent.arguments.some((argument) => argument === argumentNode) &&
          parentStart > queryEnd &&
          getQueryLoader(parent, sourceCode) === loader
        ) {
          return true;
        }
        child = parent;
        ({ parent } = child);
      }
      return false;
    }) ?? false
  );
};

const getPromiseUse = (
  call: TSESTree.CallExpression,
  loader: Loader,
  sourceCode: TSESLint.SourceCode,
): "wait" | "uncaught" | null => {
  let expression = getOuterExpression(call);
  let hasCatch = false;
  let chained = getChainedCall(expression);
  while (chained != null) {
    hasCatch ||= hasRejectionHandler(chained, sourceCode);
    expression = getOuterExpression(chained);
    chained = getChainedCall(expression);
  }
  const { parent } = expression;
  if (isWaitedExpression(expression, loader)) {
    return isNeededByLaterQuery(expression, loader, sourceCode) ? null : "wait";
  }
  return !hasCatch &&
    parent.type === AST_NODE_TYPES.UnaryExpression &&
    parent.operator === "void"
    ? "uncaught"
    : null;
};

export default defineRule({
  meta: {
    type: "problem",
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
        const loader = getQueryLoader(node, sourceCode);
        if (loader == null) return;
        const messageId = getPromiseUse(node, loader, sourceCode);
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
