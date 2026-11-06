import { defineRule } from "@oxlint/plugins";

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Report files selected for a module-name repair." },
    schema: [],
    messages: {
      policy:
        "This source file does not use a module file name. Rename it to use .mod.ts, .mod.tsx, .mod.server.ts, .mod.test.ts, .mod.test.tsx, or .mod.server.test.ts and update its imports.",
    },
  },
  create(context) {
    return {
      Program(node) {
        context.report({ node, messageId: "policy" });
      },
    };
  },
});
