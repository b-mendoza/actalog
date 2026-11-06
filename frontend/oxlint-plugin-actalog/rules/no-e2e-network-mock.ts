import { defineRule } from "@oxlint/plugins";

import { getRawPropertyName } from "../utilities.ts";

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Reject network replacement calls in end-to-end tests.",
    },
    schema: [],
    messages: {
      policy:
        "route, routeFromHAR, and routeWebSocket replace real network behavior in an end-to-end test. Remove the mocking call and use the real frontend and backend services.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        if (node.callee.type !== "MemberExpression") return;
        const { property } = node.callee;
        // Computed identifiers and private names also have the selector's name field.
        const name =
          property.type === "PrivateIdentifier"
            ? property.name
            : getRawPropertyName(property, false);
        if (
          name === "route" ||
          name === "routeFromHAR" ||
          name === "routeWebSocket"
        ) {
          context.report({ node, messageId: "policy" });
        }
      },
    };
  },
});
