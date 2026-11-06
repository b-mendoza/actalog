import type { ESTree } from "@oxlint/plugins";
import { defineRule } from "@oxlint/plugins";

import { getRawPropertyName } from "../utilities.ts";

const isContextReportCallee = (callee: ESTree.Node): boolean => {
  if (
    callee.type !== "MemberExpression" ||
    callee.object.type !== "Identifier" ||
    callee.object.name !== "context"
  ) {
    return false;
  }
  const reportName =
    callee.property.type === "PrivateIdentifier"
      ? callee.property.name
      : getRawPropertyName(callee.property, false);
  return reportName === "report";
};

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Require typed rule exports and shared message templates.",
    },
    schema: [],
    messages: {
      policy:
        "context.report uses inline message text instead of a shared template. Add the template to meta.messages, then report with messageId and data so diagnostics stay consistent.",
      defaultContract:
        "This default export does not show the defineRule call that checks the rule contract. Use export default defineRule({ meta, create }) so the export states that contract.",
    },
  },
  create(context) {
    return {
      Property(node) {
        const object = node.parent;
        if (
          object.type !== "ObjectExpression" ||
          object.parent.type !== "CallExpression"
        ) {
          return;
        }
        if (
          isContextReportCallee(object.parent.callee) &&
          getRawPropertyName(node.key, false) === "message"
        ) {
          context.report({ node, messageId: "policy" });
        }
      },
      ExportDefaultDeclaration(node) {
        const { declaration } = node;
        if (
          declaration.type !== "CallExpression" ||
          declaration.callee.type !== "Identifier" ||
          declaration.callee.name !== "defineRule"
        ) {
          context.report({ node, messageId: "defaultContract" });
        }
      },
    };
  },
});
