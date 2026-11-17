import type { TSESTree } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Reject network replacement calls in end-to-end tests.",
    },
    messages: {
      policy:
        "route, routeFromHAR, and routeWebSocket replace real network behavior in an end-to-end test. Remove the mocking call and use the real frontend and backend services.",
    },
  },
  create(context) {
    return {
      "CallExpression[callee.type='MemberExpression']:matches([callee.property.name=/^(route|routeFromHAR|routeWebSocket)$/], [callee.property.value=/^(route|routeFromHAR|routeWebSocket)$/])"(
        node: TSESTree.CallExpression & { callee: TSESTree.MemberExpression },
      ) {
        context.report({ node, messageId: "policy" });
      },
    };
  },
});
