import { defineRule } from "../define-rule.ts";

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Require typed rule exports and shared message templates.",
    },
    messages: {
      policy:
        "context.report uses inline message text instead of a shared template. Add the template to meta.messages, then report with messageId and data so diagnostics stay consistent.",
      defaultContract:
        "This default export does not show the defineRule call that checks the rule contract. Use export default defineRule({ meta, create }) so the export states that contract.",
    },
  },
  create(context) {
    return {
      "CallExpression[callee.object.name='context']:matches([callee.property.name='report'], [callee.property.value='report']) > ObjectExpression > Property:matches([key.name='message'], [key.value='message'])"(
        node,
      ) {
        context.report({ node, messageId: "policy" });
      },
      "ExportDefaultDeclaration:not([declaration.type='CallExpression'][declaration.callee.name='defineRule'])"(
        node,
      ) {
        context.report({ node, messageId: "defaultContract" });
      },
    };
  },
});
