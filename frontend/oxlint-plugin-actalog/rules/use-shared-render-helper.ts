import type { TSESLint, TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import type { RuleContext } from "../type-queries.ts";
import { isModuleExport } from "../type-queries.ts";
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

const getRenderExportSource = (
  node: TSESTree.Node,
  context: RuleContext,
): string | null =>
  isModuleExport(node, context, {
    moduleName: "@testing-library/react",
    exportName: "render",
  })
    ? "@testing-library/react"
    : null;

const getImportRenderSource = (
  specifier: TSESTree.ImportSpecifier,
  context: RuleContext,
  source: string,
): string | null => {
  return TESTING_LIBRARY_SOURCES.has(source) &&
    getImportedName(specifier) === "render"
    ? source
    : getRenderExportSource(specifier.local, context);
};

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
  return variable == null
    ? null
    : getTestingLibraryNamespaceImportSource(variable);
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
        if (node.importKind === "type") return;
        for (const specifier of node.specifiers) {
          if (
            specifier.type !== AST_NODE_TYPES.ImportSpecifier ||
            specifier.importKind === "type"
          ) {
            continue;
          }
          const source = getImportRenderSource(
            specifier,
            context,
            node.source.value,
          );
          if (source == null) continue;
          context.report({
            node: specifier,
            messageId: "directTestingLibraryRender",
            data: {
              renderReference: specifier.local.name,
              source,
            },
          });
        }
      },
      CallExpression(node) {
        if (node.callee.type !== AST_NODE_TYPES.MemberExpression) return;
        const source =
          getDirectRenderSource(node.callee, context.sourceCode) ??
          getRenderExportSource(node.callee, context);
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
