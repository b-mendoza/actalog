import type { TSESLint, TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import { isModuleExport } from "../type-queries.ts";
import {
  getRawPropertyName,
  getReferencedVariable,
  getRuntimeImportDeclaration,
  getStaticPropertyName,
  isTestFile,
} from "../utilities.ts";

const TESTING_LIBRARY_SOURCES = new Set([
  "@testing-library/react",
  "@testing-library/react/pure",
]);

const getDirectRenderSource = (
  callee: TSESTree.MemberExpression,
  sourceCode: TSESLint.SourceCode,
): string | null => {
  if (
    callee.object.type !== AST_NODE_TYPES.Identifier ||
    getStaticPropertyName(callee) !== "render"
  ) {
    return null;
  }
  const variable = getReferencedVariable(callee.object, sourceCode);
  if (variable == null) return null;
  for (const definition of variable.defs) {
    if (definition.node.type !== AST_NODE_TYPES.ImportNamespaceSpecifier) {
      continue;
    }
    const declaration = getRuntimeImportDeclaration(definition);
    if (
      declaration != null &&
      TESTING_LIBRARY_SOURCES.has(declaration.source.value)
    ) {
      return declaration.source.value;
    }
  }
  return null;
};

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
        reportRender(callee, getDirectRenderSource(callee, context.sourceCode));
      },
    };
  },
});
