import type { TSESLint, TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import type { RuleContext } from "../module-symbols.ts";
import { doesReferToModuleExport } from "../module-symbols.ts";
import { unwrapExpression } from "../utilities.ts";

const EFFECT_MODULE = "effect/Effect";
const EMPTY_COUNT = 0;
const CURRIED_ARG_COUNT = 1;
const DATA_FIRST_ARG_COUNT = 2;

const ALWAYS_PROHIBITED_EXPORTS = [
  { moduleName: EFFECT_MODULE, exportName: "ignore" },
  { moduleName: EFFECT_MODULE, exportName: "ignoreCause" },
  { moduleName: EFFECT_MODULE, exportName: "orDie" },
  { moduleName: EFFECT_MODULE, exportName: "orElseSucceed" },
  { moduleName: EFFECT_MODULE, exportName: "option" },
  { moduleName: EFFECT_MODULE, exportName: "eventually" },
] as const;

const CATCH_EXPORTS = [
  { moduleName: EFFECT_MODULE, exportName: "catch" },
  { moduleName: EFFECT_MODULE, exportName: "catchCause" },
  { moduleName: EFFECT_MODULE, exportName: "catchEager" },
] as const;

const EFFECT_VOID = { moduleName: EFFECT_MODULE, exportName: "void" } as const;
const EFFECT_SUCCEED = {
  moduleName: EFFECT_MODULE,
  exportName: "succeed",
} as const;

type CatchHandler =
  | TSESTree.ArrowFunctionExpression
  | TSESTree.FunctionExpression;

const doesMatchAnyExport = (
  node: TSESTree.Node,
  context: RuleContext,
  exports: ReadonlyArray<{
    readonly moduleName: string;
    readonly exportName: string;
  }>,
): boolean =>
  exports.some((moduleExport) =>
    doesReferToModuleExport(node, context, moduleExport),
  );

const getCatchHandlerArgument = (
  node: TSESTree.CallExpression,
): TSESTree.Expression | null => {
  const { length } = node.arguments;
  if (length !== CURRIED_ARG_COUNT && length !== DATA_FIRST_ARG_COUNT) {
    return null;
  }
  const argument =
    length === CURRIED_ARG_COUNT ? node.arguments[0] : node.arguments[1];
  return argument == null || argument.type === AST_NODE_TYPES.SpreadElement
    ? null
    : argument;
};

const isCatchHandler = (node: TSESTree.Node): node is CatchHandler =>
  node.type === AST_NODE_TYPES.ArrowFunctionExpression ||
  node.type === AST_NODE_TYPES.FunctionExpression;

const isNestedFunction = (node: TSESTree.Node): boolean =>
  isCatchHandler(node) || node.type === AST_NODE_TYPES.FunctionDeclaration;

const isAstNode = (value: unknown): value is TSESTree.Node =>
  typeof value === "object" &&
  value != null &&
  "type" in value &&
  typeof value.type === "string";

const visitChildValue = (
  value: unknown,
  visitorKeys: TSESLint.SourceCode.VisitorKeys,
  results: TSESTree.ReturnStatement[],
): void => {
  if (Array.isArray(value)) {
    for (const item of value) {
      if (isAstNode(item)) collectOwnReturns(item, visitorKeys, results);
    }
    return;
  }
  if (isAstNode(value)) collectOwnReturns(value, visitorKeys, results);
};

const collectOwnReturns = (
  node: TSESTree.Node,
  visitorKeys: TSESLint.SourceCode.VisitorKeys,
  results: TSESTree.ReturnStatement[],
): void => {
  if (isNestedFunction(node)) return;
  if (node.type === AST_NODE_TYPES.ReturnStatement) {
    results.push(node);
    return;
  }
  const keys = visitorKeys[node.type] ?? [];
  for (const [key, value] of Object.entries(node)) {
    if (keys.includes(key)) visitChildValue(value, visitorKeys, results);
  }
};

const isDirectVoidOrSucceed = (
  expression: TSESTree.Expression,
  context: RuleContext,
): boolean => {
  const returned = unwrapExpression(expression);
  return (
    doesReferToModuleExport(returned, context, EFFECT_VOID) ||
    (returned.type === AST_NODE_TYPES.CallExpression &&
      doesReferToModuleExport(returned.callee, context, EFFECT_SUCCEED))
  );
};

const isSwallowingHandlerBody = (
  handler: CatchHandler,
  context: RuleContext,
): boolean => {
  if (handler.body.type !== AST_NODE_TYPES.BlockStatement) {
    return isDirectVoidOrSucceed(handler.body, context);
  }
  const returns: TSESTree.ReturnStatement[] = [];
  collectOwnReturns(handler.body, context.sourceCode.visitorKeys, returns);
  return (
    returns.length > EMPTY_COUNT &&
    returns.every(
      (statement) =>
        statement.argument != null &&
        isDirectVoidOrSucceed(statement.argument, context),
    )
  );
};

const isSwallowingCatch = (
  node: TSESTree.CallExpression,
  context: RuleContext,
): boolean => {
  if (!doesMatchAnyExport(node.callee, context, CATCH_EXPORTS)) return false;
  const argument = getCatchHandlerArgument(node);
  if (argument == null) return false;
  const handler = unwrapExpression(argument);
  return isCatchHandler(handler) && isSwallowingHandlerBody(handler, context);
};

export default defineRule({
  meta: {
    docs: {
      description:
        "Disallow swallowing Effect failures with ignore, orDie, orElseSucceed, option, eventually, or void/succeed catch fallbacks.",
    },
    messages: {
      swallowedFailure:
        "`{{source}}` hides a typed failure or turns it into a defect. Preserve it with Effect.mapError or Effect.fail, recover explicitly with Effect.catchTag, and map the final failure in runtime.run.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        if (
          doesMatchAnyExport(node.callee, context, ALWAYS_PROHIBITED_EXPORTS) ||
          isSwallowingCatch(node, context)
        ) {
          context.report({
            node,
            messageId: "swallowedFailure",
            data: { source: context.sourceCode.getText(node.callee) },
          });
        }
        for (const argument of node.arguments) {
          if (
            argument.type !== AST_NODE_TYPES.SpreadElement &&
            doesMatchAnyExport(argument, context, ALWAYS_PROHIBITED_EXPORTS)
          ) {
            context.report({
              node: argument,
              messageId: "swallowedFailure",
              data: { source: context.sourceCode.getText(argument) },
            });
          }
        }
      },
    };
  },
});
