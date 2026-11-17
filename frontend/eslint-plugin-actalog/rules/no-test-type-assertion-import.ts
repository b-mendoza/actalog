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
    type: "problem",
    docs: { description: "Reject runtime Vitest static type assertions." },
    messages: {
      policy:
        "expectTypeOf tests a static type. Remove this assertion. Put the expected type on the production declaration with `: ExpectedType`, or constrain the value with `satisfies ExpectedType`. TypeScript checks this contract during the type check. Use Vitest `expect(...)` only for runtime behavior.",
    },
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        if (
          node.source.value.trim() !== "vitest" ||
          node.importKind === "type"
        ) {
          return;
        }
        for (const specifier of node.specifiers) {
          if (
            specifier.type === AST_NODE_TYPES.ImportNamespaceSpecifier ||
            (specifier.type === AST_NODE_TYPES.ImportSpecifier &&
              specifier.importKind !== "type" &&
              isRestrictedName(specifier.imported))
          ) {
            context.report({ node: specifier, messageId: "policy" });
          }
        }
      },
      ExportNamedDeclaration(node) {
        if (
          node.source?.value.trim() !== "vitest" ||
          node.exportKind === "type"
        ) {
          return;
        }
        for (const specifier of node.specifiers) {
          if (
            specifier.exportKind !== "type" &&
            isRestrictedName(specifier.local)
          ) {
            context.report({ node: specifier, messageId: "policy" });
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
