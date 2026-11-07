import { defineRule } from "@oxlint/plugins";

import {
  functionOwner,
  getStaticPropertyName,
  isGlobal,
} from "../utilities.ts";

const EMPTY_COUNT = 0;

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Keep clock reads inside functions." },
    messages: {
      moduleTime:
        "This clock read runs at module scope, so later requests reuse the process start time. Read the clock inside the function that needs it or pass the time in: `function createRecord() { return { createdAt: new Date() }; }`.",
    },
  },
  create(context) {
    return {
      NewExpression(node) {
        if (
          node.arguments.length > EMPTY_COUNT ||
          !isGlobal(node.callee, "Date", context.sourceCode)
        ) {
          return;
        }
        if (functionOwner(node).type === "Program") {
          context.report({ node, messageId: "moduleTime" });
        }
      },
      CallExpression(node) {
        const { callee } = node;
        if (
          callee.type !== "MemberExpression" ||
          getStaticPropertyName(callee) !== "now"
        ) {
          return;
        }
        if (
          !isGlobal(callee.object, "Date", context.sourceCode) &&
          !isGlobal(callee.object, "performance", context.sourceCode)
        ) {
          return;
        }
        if (functionOwner(node).type === "Program") {
          context.report({ node, messageId: "moduleTime" });
        }
      },
    };
  },
});
