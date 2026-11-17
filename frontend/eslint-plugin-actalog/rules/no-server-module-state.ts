import { defineRule } from "../define-rule.ts";

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Reject module-scope mutable server bindings." },
    messages: {
      policy:
        "Concurrent server requests share this module-scope let or var state. Move request-local mutation into request scope. Put request dependencies in `appBindingsMiddleware` and read them with `getAppBindings()`. Use `const` only when no request changes the value or its contents. Do not move the mutation into a module-scope object or array.",
    },
  },
  create(context) {
    return {
      "Program > VariableDeclaration[kind=/^(let|var)$/], Program > ExportNamedDeclaration > VariableDeclaration[kind=/^(let|var)$/]"(
        node,
      ) {
        context.report({ node, messageId: "policy" });
      },
    };
  },
});
