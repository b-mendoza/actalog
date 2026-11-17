import type { TSESLint, TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import {
  getReferencedVariable,
  getRuntimeImportDeclaration,
  getStaticPropertyName,
  isTestFile,
} from "../utilities.ts";

const TESTING_LIBRARY_SOURCES = new Set([
  "@testing-library/react",
  "@testing-library/react/pure",
]);

const getImportedName = (specifier: TSESTree.ImportSpecifier): string => {
  const { imported } = specifier;
  return imported.type === AST_NODE_TYPES.Identifier
    ? imported.name
    : imported.value;
};

const getTestingLibraryNamespaceImportSource = (
  variable: TSESLint.Scope.Variable,
): string | null => {
  for (const definition of variable.defs) {
    const declaration = getRuntimeImportDeclaration(definition);
    if (
      declaration == null ||
      definition.node.type !== AST_NODE_TYPES.ImportNamespaceSpecifier
    ) {
      continue;
    }
    const source = declaration.source.value;
    if (TESTING_LIBRARY_SOURCES.has(source)) return source;
  }
  return null;
};

export default defineRule({
  meta: {
    type: "problem",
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

    return {
      ImportDeclaration(node) {
        if (
          !TESTING_LIBRARY_SOURCES.has(node.source.value) ||
          node.importKind === "type"
        ) {
          return;
        }
        for (const specifier of node.specifiers) {
          if (
            specifier.type !== AST_NODE_TYPES.ImportSpecifier ||
            specifier.importKind === "type" ||
            getImportedName(specifier) !== "render"
          ) {
            continue;
          }
          context.report({
            node: specifier,
            messageId: "directTestingLibraryRender",
            data: {
              renderReference: specifier.local.name,
              source: node.source.value,
            },
          });
        }
      },
      CallExpression(node) {
        if (
          node.callee.type !== AST_NODE_TYPES.MemberExpression ||
          node.callee.object.type !== AST_NODE_TYPES.Identifier ||
          getStaticPropertyName(node.callee) !== "render"
        ) {
          return;
        }
        const variable = getReferencedVariable(
          node.callee.object,
          context.sourceCode,
        );
        const source =
          variable == null
            ? null
            : getTestingLibraryNamespaceImportSource(variable);
        if (source == null) return;
        context.report({
          node: node.callee,
          messageId: "directTestingLibraryRender",
          data: {
            renderReference: context.sourceCode.getText(node.callee),
            source,
          },
        });
      },
    };
  },
});
