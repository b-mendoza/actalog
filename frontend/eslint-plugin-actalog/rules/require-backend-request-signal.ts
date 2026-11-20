import type { TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import { backendRequestListener } from "../http-bindings.ts";
import { getHttpPropertyName, unwrapHttpExpression } from "../utilities.ts";

const hasFinalSignal = (options: TSESTree.ObjectExpression): boolean => {
  let hasSignal = false;
  for (const property of options.properties) {
    if (property.type === AST_NODE_TYPES.SpreadElement) {
      hasSignal = false;
      continue;
    }
    const name = getHttpPropertyName(property);
    if (name == null || name === "signal") hasSignal = name === "signal";
  }
  return hasSignal;
};

export default defineRule({
  meta: {
    docs: {
      description:
        "Require an explicit cancellation signal on backend requests.",
    },
    messages: {
      missingSignal:
        "`{{ source }}` must pass an options object literal with an explicit `signal` property after all spreads. Pass the request AbortSignal as `{ signal: signal ?? null }` so request cancellation stops the backend call.",
    },
  },
  create(context) {
    return backendRequestListener(context, "missingSignal", ([, argument]) => {
      const options = argument == null ? null : unwrapHttpExpression(argument);
      return (
        options?.type === AST_NODE_TYPES.ObjectExpression &&
        hasFinalSignal(options)
      );
    });
  },
});
