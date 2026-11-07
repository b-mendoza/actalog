import { defineRule } from "@oxlint/plugins";

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Require narrowing assertions before checks on narrowed values.",
    },
    messages: {
      policy:
        "expect(value instanceof Type) checks a boolean and does not narrow value for later assertions. Use expect.assert(value instanceof Type) before assertions that need the narrowed value. For a negative check, use expect(value).not.toBeInstanceOf(Type).",
    },
  },
  create(context) {
    return {
      "CallExpression[callee.name='expect'] > BinaryExpression.arguments[operator='instanceof']"(
        node,
      ) {
        context.report({ node, messageId: "policy" });
      },
    };
  },
});
