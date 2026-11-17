import { defineRule } from "../define-rule.ts";

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Require JSX in files selected as JSX modules." },
    messages: {
      policy:
        "This .mod.tsx file contains no JSX. Rename it to .mod.ts and update its imports.",
    },
  },
  create(context) {
    return {
      "Program:not(:has(JSXElement, JSXFragment))"(node) {
        context.report({ node, messageId: "policy" });
      },
    };
  },
});
