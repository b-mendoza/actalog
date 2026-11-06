import { defineRule } from "@oxlint/plugins";

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Reject module-scope mutable server bindings." },
    schema: [],
    messages: {
      policy:
        "Concurrent server requests share this module-scope let or var state. Move request-local mutation into request scope. Put request dependencies in `appBindingsMiddleware` and read them with `getAppBindings()`. Use `const` only when no request changes the value or its contents. Do not move the mutation into a module-scope object or array.",
    },
  },
  create(context) {
    return {
      VariableDeclaration(node) {
        if (node.kind !== "let" && node.kind !== "var") return;
        const { parent } = node;
        if (
          parent.type === "Program" ||
          (parent.type === "ExportNamedDeclaration" &&
            parent.parent.type === "Program")
        ) {
          context.report({ node, messageId: "policy" });
        }
      },
    };
  },
});
