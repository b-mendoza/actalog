import type { TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import { backendRequestListener } from "../http-bindings.ts";
import { getTemplatePrefix, unwrapHttpExpression } from "../utilities.ts";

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

const ASCII_TAB_OR_NEWLINE = /[\t\n\r]/gv;

const isRelativePrefix = (text: string | null): boolean => {
  if (text?.startsWith("/") !== true) return false;
  const normalized = text.replaceAll(ASCII_TAB_OR_NEWLINE, "");
  return !normalized.startsWith("//") && !normalized.startsWith("/\\");
};

export default defineRule({
  meta: {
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
    return backendRequestListener(context, "relativePath", ([argument]) =>
      hasRelativePath(argument),
    );
  },
});
