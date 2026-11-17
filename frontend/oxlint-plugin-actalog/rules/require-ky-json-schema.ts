import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import { getHttpRequestKind } from "../http-bindings.ts";
import { matchMemberFromModule } from "../type-queries.ts";
import { getStaticPropertyName, unwrapHttpExpression } from "../utilities.ts";

const EMPTY_ARGUMENT_COUNT = 0;
const RESPONSE_PROMISE = { moduleName: "ky", exportNames: ["ResponsePromise"] };

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Require a response schema on Ky JSON requests." },
    messages: {
      missingSchema:
        "`{{ source }}` calls `.json()` without a response schema. Pass the Zod response schema with `.json(schema)`. Ky validates the body; do not parse it again later.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const callee = unwrapHttpExpression(node.callee);
        if (
          callee.type !== AST_NODE_TYPES.MemberExpression ||
          getStaticPropertyName(callee) !== "json" ||
          node.arguments.length > EMPTY_ARGUMENT_COUNT
        ) {
          return;
        }
        const request = unwrapHttpExpression(callee.object);
        const isRequestCall = request.type === AST_NODE_TYPES.CallExpression;
        const isTrackedRequest =
          isRequestCall && getHttpRequestKind(request, context) != null;
        // A stored request or a typed Ky client needs the member declaration.
        if (
          !isTrackedRequest &&
          matchMemberFromModule(callee, context, RESPONSE_PROMISE) !== "match"
        ) {
          return;
        }
        context.report({
          node,
          messageId: "missingSchema",
          data: {
            source: context.sourceCode
              .getText(isRequestCall ? request.callee : request)
              .replaceAll(/\s+/gv, ""),
          },
        });
      },
    };
  },
});
