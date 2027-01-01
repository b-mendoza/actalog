import type { TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import { matchTypeMemberFromModule } from "../type-queries.ts";
import { isTransparentExpression } from "../utilities.ts";

const EFFECT_TYPE_TARGET = {
  moduleName: "effect/Effect",
  exportNames: ["Effect"],
  memberName: "~effect/Effect",
} as const;

const isAwaitOrVoid = (
  node: TSESTree.Node,
): node is
  | TSESTree.AwaitExpression
  | (TSESTree.UnaryExpression & { operator: "void" }) =>
  node.type === AST_NODE_TYPES.AwaitExpression ||
  (node.type === AST_NODE_TYPES.UnaryExpression && node.operator === "void");

const unwrapDiscardedExpression = (
  node: TSESTree.Expression,
): TSESTree.Node => {
  let expression: TSESTree.Node = node;
  while (isAwaitOrVoid(expression) || isTransparentExpression(expression)) {
    expression = isAwaitOrVoid(expression)
      ? expression.argument
      : expression.expression;
  }
  return expression;
};

const isIgnoredStatementExpression = (node: TSESTree.Node): boolean =>
  node.type === AST_NODE_TYPES.AssignmentExpression ||
  node.type === AST_NODE_TYPES.YieldExpression;

export default defineRule({
  meta: {
    docs: {
      description:
        "Require standalone Effect expressions to be yielded, returned, or executed at the boundary.",
    },
    messages: {
      discardedEffect:
        "`{{source}}` discards a lazy Effect, so this operation never runs. Use `yield* {{source}}` inside Effect.gen, return the program, or pass it to runtime.run at the server boundary. Neither await nor void executes it.",
    },
  },
  create(context) {
    return {
      ExpressionStatement(node) {
        const target = unwrapDiscardedExpression(node.expression);
        if (isIgnoredStatementExpression(target)) return;
        if (
          matchTypeMemberFromModule(target, context, EFFECT_TYPE_TARGET) ===
          "match"
        ) {
          context.report({
            node,
            messageId: "discardedEffect",
            data: { source: context.sourceCode.getText(target) },
          });
        }
      },
    };
  },
});
