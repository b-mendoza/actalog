import { defineRule } from "../define-rule.ts";

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Reject catch clauses in server code." },
    messages: {
      policy:
        "A server catch clause can treat programming errors as dependency failures. Await ResultAsync.fromPromise for the dependency call, check result.isErr(), then throw result.error at the tRPC boundary. Use try/finally without catch for cleanup.",
    },
  },
  create(context) {
    return {
      TryStatement(node) {
        if (node.handler == null) return;
        context.report({ node, messageId: "policy" });
      },
    };
  },
});
