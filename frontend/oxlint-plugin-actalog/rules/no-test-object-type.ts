import { defineRule } from "@oxlint/plugins";

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Require production types instead of test-local object declarations.",
    },
    schema: [],
    messages: {
      policy:
        "This declaration defines a test-local object type. Export a schema-derived type beside its schema, such as `export type X = z.output<typeof xSchema>`, and import it into this test. Do not keep a parallel test-only object type.",
    },
  },
  create(context) {
    return {
      TSTypeAliasDeclaration(node) {
        if (node.typeAnnotation.type === "TSTypeLiteral") {
          context.report({ node, messageId: "policy" });
        }
      },
      TSInterfaceDeclaration(node) {
        context.report({ node, messageId: "policy" });
      },
    };
  },
});
