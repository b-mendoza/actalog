import type { TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import { getRuntimeNamespaceSource } from "../imports.ts";
import { isModuleExport } from "../module-symbols.ts";
import {
  getRawPropertyName,
  getStaticPropertyName,
  isTestFile,
} from "../utilities.ts";

const TESTING_LIBRARY_SOURCES = new Set([
  "@testing-library/react",
  "@testing-library/react/pure",
]);

export default defineRule({
  meta: {
    docs: {
      description: "Require the shared render helper in tests.",
    },
    messages: {
      directTestingLibraryRender:
        "Do not use `{{ renderReference }}` from the `{{ source }}` package directly. Import `renderComponent` from `#/tests/utils/renderers/renderers.mod` and call `renderComponent(jsx)`. The helper runs `userEvent.setup()` and returns the Testing Library result with `user`. Use the returned `user` for interactions. Do not bypass the helper with another import form.",
    },
  },
  create(context) {
    if (!isTestFile(context.filename)) return {};

    const reportRender = (
      node: TSESTree.ImportSpecifier | TSESTree.MemberExpression,
      directSource: string | null,
    ): void => {
      const reference =
        node.type === AST_NODE_TYPES.ImportSpecifier ? node.local : node;
      if (
        directSource == null &&
        !isModuleExport(reference, context, {
          moduleName: "@testing-library/react",
          exportName: "render",
        })
      ) {
        return;
      }
      context.report({
        node,
        messageId: "directTestingLibraryRender",
        data: {
          renderReference:
            reference.type === AST_NODE_TYPES.Identifier
              ? reference.name
              : context.sourceCode.getText(reference),
          source: directSource ?? "@testing-library/react",
        },
      });
    };

    return {
      ImportDeclaration({ importKind, source, specifiers }) {
        if (importKind === "type") return;
        for (const specifier of specifiers) {
          if (
            specifier.type !== AST_NODE_TYPES.ImportSpecifier ||
            specifier.importKind === "type"
          ) {
            continue;
          }
          const directSource =
            TESTING_LIBRARY_SOURCES.has(source.value) &&
            getRawPropertyName(specifier.imported, false) === "render"
              ? source.value
              : null;
          reportRender(specifier, directSource);
        }
      },
      CallExpression({ callee }) {
        if (callee.type !== AST_NODE_TYPES.MemberExpression) return;
        const directSource =
          getStaticPropertyName(callee) === "render"
            ? getRuntimeNamespaceSource(
                callee.object,
                context.sourceCode,
                TESTING_LIBRARY_SOURCES,
              )
            : null;
        reportRender(callee, directSource);
      },
    };
  },
});
