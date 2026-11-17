import type { TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import { getHttpRequestKind } from "../http-bindings.ts";
import {
  getTemplatePrefix,
  isServerModule,
  isTestFile,
  unwrapHttpExpression,
} from "../utilities.ts";

const hasRelativePath = (argument: TSESTree.Node | undefined): boolean => {
  if (argument == null) return false;
  const path = unwrapHttpExpression(argument);
  if (path.type === AST_NODE_TYPES.TemplateLiteral) {
    return isRelativePrefix(getTemplatePrefix(path));
  }
  return (
    path.type === AST_NODE_TYPES.Literal &&
    typeof path.value === "string" &&
    isRelativePrefix(path.value)
  );
};

const isRelativePrefix = (text: string | null): boolean =>
  text != null &&
  text.startsWith("/") &&
  !text.startsWith("//") &&
  !text.startsWith("/\\");

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Require relative backend paths after app bindings set the base URL.",
    },
    messages: {
      relativePath:
        '`{{ source }}` must use a path that starts with a single `/`. App bindings set the base URL; pass a relative path such as `"/api/health"` as the first argument.',
    },
  },
  create(context) {
    if (
      isTestFile(context.filename) ||
      !isServerModule(context.filename, context.cwd)
    ) {
      return {};
    }
    return {
      CallExpression(node) {
        if (getHttpRequestKind(node, context.sourceCode) !== "backend-client") {
          return;
        }
        const [argument] = node.arguments;
        if (hasRelativePath(argument)) return;
        context.report({
          node,
          messageId: "relativePath",
          data: {
            source: context.sourceCode
              .getText(node.callee)
              .replaceAll(/\s+/gv, ""),
          },
        });
      },
    };
  },
});
