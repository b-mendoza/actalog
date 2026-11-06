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
        "expect(value instanceof Type) does not narrow value for later assertions. Use expect.assert(value instanceof Type) first, then assert on the narrowed value.",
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
