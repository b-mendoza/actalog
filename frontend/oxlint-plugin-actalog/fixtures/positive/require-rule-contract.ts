import { defineRule } from "../../define-rule.ts";
export default defineRule({
  create(context) {
    return {
      Program(node) {
        context.report({
          node,
          messageId: "valid",
          data: { message: "allowed" },
        });
      },
    };
  },
  meta: { messages: { valid: "{{message}}" } },
});
export function other(reporter: {
  report(options: { message: string }): void;
}) {
  reporter.report({ message: "allowed" });
}
