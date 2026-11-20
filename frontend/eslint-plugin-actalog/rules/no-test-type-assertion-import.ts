import type { TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";

const isRestrictedName = (
  name: TSESTree.Identifier | TSESTree.StringLiteral,
): boolean => {
  const value = name.type === AST_NODE_TYPES.Literal ? name.value : name.name;
  return value === "expectTypeOf" || value === "*";
};

export default defineRule({
  meta: {
    docs: { description: "Reject runtime Vitest static type assertions." },
    messages: {
      policy:
        "expectTypeOf tests a static type. Remove this assertion. Put the expected type on the production declaration with `: ExpectedType`, or constrain the value with `satisfies ExpectedType`. TypeScript checks this contract during the type check. Use Vitest `expect(...)` only for runtime behavior.",
    },
  },
  create(context) {
    return {
      ImportDeclaration({ source, importKind, specifiers }) {
        const moduleName = source.value.trim();
        if (moduleName !== "vitest" || importKind === "type") return;
        for (const node of specifiers) {
          if (
            node.type === AST_NODE_TYPES.ImportNamespaceSpecifier ||
            (node.type === AST_NODE_TYPES.ImportSpecifier &&
              node.importKind !== "type" &&
              isRestrictedName(node.imported))
          ) {
            context.report({ node, messageId: "policy" });
          }
        }
      },
      ExportNamedDeclaration({ source, exportKind, specifiers }) {
        const moduleName = source?.value.trim();
        if (moduleName !== "vitest" || exportKind === "type") return;
        for (const node of specifiers) {
          if (node.exportKind !== "type" && isRestrictedName(node.local)) {
            context.report({ node, messageId: "policy" });
          }
        }
      },
      ExportAllDeclaration(node) {
        if (
          node.source.value.trim() === "vitest" &&
          node.exportKind !== "type"
        ) {
          context.report({ node, messageId: "policy" });
        }
      },
    };
  },
});
