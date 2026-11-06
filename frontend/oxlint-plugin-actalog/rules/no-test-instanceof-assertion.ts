import { defineRule } from "@oxlint/plugins";

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Require narrowing assertions before checks on narrowed values.",
    },
    schema: [],
    messages: {
      policy:
        "expect(value instanceof Type) does not narrow value for later assertions. Use expect.assert(value instanceof Type) first, then assert on the narrowed value.",
    },
  },
  create(context) {
    return {
      BinaryExpression(node) {
        const { parent } = node;
        if (
          node.operator === "instanceof" &&
          parent.type === "CallExpression" &&
          parent.callee.type === "Identifier" &&
          parent.callee.name === "expect" &&
          parent.arguments.includes(node)
        ) {
          context.report({ node, messageId: "policy" });
        }
      },
    };
  },
});
