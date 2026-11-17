import { defineRule } from "../define-rule.ts";

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Require production types instead of test-local object declarations.",
    },
    messages: {
      policy:
        "This declaration defines a test-local object type. Export a schema-derived type beside its schema, such as `export type X = z.output<typeof xSchema>`, and import it into this test. Do not keep a parallel test-only object type.",
    },
  },
  create(context) {
    return {
      "TSTypeAliasDeclaration[typeAnnotation.type='TSTypeLiteral'], TSInterfaceDeclaration"(
        node,
      ) {
        context.report({ node, messageId: "policy" });
      },
    };
  },
});
