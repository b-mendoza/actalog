import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import { getHttpBindingKind } from "../http-bindings.ts";
import { isFunction, isTestFile } from "../utilities.ts";

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Keep HTTP client creation inside request scope." },
    messages: {
      moduleClient:
        "`{{ source }}` creates an HTTP client at module scope. Create clients in `appBindingsMiddleware` for each request and read them with `getAppBindings()`.",
    },
  },
  create(context) {
    if (isTestFile(context.filename)) return {};
    return {
      CallExpression(node) {
        if (getHttpBindingKind(node.callee, context.sourceCode) !== "factory") {
          return;
        }
        let { parent } = node;
        while (parent.type !== AST_NODE_TYPES.Program) {
          if (isFunction(parent)) return;
          ({ parent } = parent);
        }
        context.report({
          node,
          messageId: "moduleClient",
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
