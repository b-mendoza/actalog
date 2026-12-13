import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import { backendRequestListener } from "../http-bindings.ts";
import {
  getLastDecisiveProperty,
  getObjectKeyName,
  unwrapHttpExpression,
} from "../utilities.ts";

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
        getLastDecisiveProperty(options, "signal", getObjectKeyName) != null
      );
    });
  },
});
