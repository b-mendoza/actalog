import { defineRule } from "../define-rule.ts";
import { getPlaywrightMethod } from "../type-queries.ts";

const PLAYWRIGHT_NETWORK_TARGET = {
  methods: new Set(["route", "routeFromHAR", "routeWebSocket"]),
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
        if (
          getPlaywrightMethod(node, context, PLAYWRIGHT_NETWORK_TARGET) != null
        ) {
          context.report({ node, messageId: "policy" });
        }
      },
    };
  },
});
