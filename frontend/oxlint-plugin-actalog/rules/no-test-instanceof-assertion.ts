import type { TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import { importedName } from "../utilities.ts";

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Require narrowing assertions before checks on narrowed values.",
    },
    messages: {
      policy:
        'expect(value instanceof Type) checks a boolean and does not narrow value for later assertions. Use expect.assert(value instanceof Type) before assertions that need the narrowed value. unicorn/no-instanceof-builtins rejects instanceof with Array, Function, String, Number, Boolean, BigInt, and Symbol. For Array, use expect.assert(Array.isArray(value)). For the other six types, use a typeof check, such as expect.assert(typeof value === "string"). For a negative check, use expect(value).not.toBeInstanceOf(Type).',
    },
  },
  create(context) {
    return {
      "CallExpression > BinaryExpression.arguments[operator='instanceof']"(
        node: TSESTree.BinaryExpression,
      ) {
        const call = node.parent;
        if (call.type !== AST_NODE_TYPES.CallExpression) return;
        const { callee } = call;
        if (
          (callee.type === AST_NODE_TYPES.Identifier &&
            callee.name === "expect") ||
          importedName(callee, "vitest", context.sourceCode) === "expect"
        ) {
          context.report({ node, messageId: "policy" });
        }
      },
    };
  },
});
