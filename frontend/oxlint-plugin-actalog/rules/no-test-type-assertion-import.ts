import type { ESTree } from "@oxlint/plugins";
import { defineRule } from "@oxlint/plugins";

const isRestrictedName = (name: ESTree.ModuleExportName): boolean => {
  const value = name.type === "Literal" ? name.value : name.name;
  return value === "expectTypeOf" || value === "*";
};

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Reject runtime Vitest static type assertions." },
    schema: [],
    messages: {
      policy:
        "expectTypeOf tests a static type. Remove this assertion. Put the expected type on the production declaration with `: ExpectedType`, or constrain the value with `satisfies ExpectedType`. TypeScript checks this contract during the type check. Use Vitest `expect(...)` only for runtime behavior.",
    },
  },
  create(context) {
    return {
      ImportNamespaceSpecifier(node) {
        const declaration = node.parent;
        if (
          declaration.type === "ImportDeclaration" &&
          declaration.source.value.trim() === "vitest" &&
          declaration.importKind !== "type"
        ) {
          context.report({ node, messageId: "policy" });
        }
      },
      ImportSpecifier(node) {
        const declaration = node.parent;
        if (
          declaration.type !== "ImportDeclaration" ||
          declaration.source.value.trim() !== "vitest" ||
          declaration.importKind === "type" ||
          node.importKind === "type"
        ) {
          return;
        }
        if (isRestrictedName(node.imported)) {
          context.report({ node, messageId: "policy" });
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
