import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import { getMemberName, matchTypeMemberFromModule } from "../type-queries.ts";
import { unwrapExpression } from "../utilities.ts";

const MOCK_METHODS = new Set(["route", "routeFromHAR", "routeWebSocket"]);
const PLAYWRIGHT_NETWORK_TARGETS = {
  moduleName: "@playwright/test",
  exportNames: ["BrowserContext", "Page"],
};

export default defineRule({
  meta: {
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
      CallExpression(node) {
        const callee = unwrapExpression(node.callee);
        if (callee.type !== AST_NODE_TYPES.MemberExpression) return;
        const method = getMemberName(callee, context);
        if (
          method == null ||
          !MOCK_METHODS.has(method) ||
          matchTypeMemberFromModule(callee.object, context, {
            ...PLAYWRIGHT_NETWORK_TARGETS,
            memberName: method,
          }) === "no-match"
        ) {
          return;
        }
        context.report({ node, messageId: "policy" });
      },
    };
  },
});
