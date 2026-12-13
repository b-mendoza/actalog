import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import { getMemberName } from "../module-symbols.ts";
import { matchTypeMemberFromModule } from "../type-queries.ts";
import { unwrapExpression } from "../utilities.ts";

const UNWRAP_METHODS = new Set([
  "match",
  "unwrapOr",
  "_unsafeUnwrap",
  "_unsafeUnwrapErr",
]);

export default defineRule({
  meta: {
    docs: {
      description: "Require explicit error handling for neverthrow results.",
    },
    messages: {
      policy:
        "Do not call `{{method}}()` on a neverthrow result. Use an `isErr()` guard: `const result = await operation(); if (result.isErr()) { throw result.error; } return result.value;`. Or return the result to a caller that checks it.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const callee = unwrapExpression(node.callee);
        if (callee.type !== AST_NODE_TYPES.MemberExpression) return;
        const method = getMemberName(callee, context);
        if (method == null || !UNWRAP_METHODS.has(method)) return;

        const resultMember = matchTypeMemberFromModule(callee.object, context, {
          moduleName: "neverthrow",
          exportNames: ["Ok", "Err", "ResultAsync"],
          memberName: method,
        });
        // ResultAsync has no unsafe unwrap methods. Check its match declaration
        // to identify that receiver even when the unsafe call is a type error.
        const isUnsafeAsyncCall =
          (method === "_unsafeUnwrap" || method === "_unsafeUnwrapErr") &&
          matchTypeMemberFromModule(callee.object, context, {
            moduleName: "neverthrow",
            exportNames: ["ResultAsync"],
            memberName: "match",
          }) === "match";
        if (resultMember === "match" || isUnsafeAsyncCall) {
          context.report({ node, messageId: "policy", data: { method } });
        }
      },
    };
  },
});
