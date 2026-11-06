import { defineRule } from "@oxlint/plugins";

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Reject try statements in server code." },
    schema: [],
    messages: {
      policy:
        "A server try/catch can catch programming errors as dependency failures. Await ResultAsync.fromPromise for the dependency call, check result.isErr(), then throw result.error at the tRPC boundary.",
    },
  },
  create(context) {
    return {
      TryStatement(node) {
        context.report({ node, messageId: "policy" });
      },
    };
  },
});
