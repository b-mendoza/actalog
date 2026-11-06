import { defineRule } from "@oxlint/plugins";

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Require JSX in files selected as JSX modules." },
    schema: [],
    messages: {
      policy:
        "This .mod.tsx file contains no JSX. Rename it to .mod.ts and update its imports.",
    },
  },
  create(context) {
    let hasJsx = false;
    return {
      JSXElement() {
        hasJsx = true;
      },
      JSXFragment() {
        hasJsx = true;
      },
      "Program:exit"(node) {
        if (!hasJsx) context.report({ node, messageId: "policy" });
      },
    };
  },
});
