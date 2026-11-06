import { defineRule } from "@oxlint/plugins";
export default defineRule({
  create(context) {
    return {
      Program(node) {
        context.report({ node, messageId: "valid" });
      },
    };
  },
  meta: { messages: { valid: "valid" } },
});
export function other(reporter: {
  report(options: { message: string }): void;
}) {
  reporter.report({ message: "allowed" });
}
