import type { TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import { getHttpBindingKind } from "../http-bindings.ts";
import type { RuleContext } from "../type-queries.ts";
import { matchMemberFromModule } from "../type-queries.ts";
import {
  getStaticPropertyName,
  isFunction,
  isTestFile,
  unwrapHttpExpression,
} from "../utilities.ts";

const FACTORY_MEMBERS = new Set(["create", "extend"]);
const KY_INSTANCE = { moduleName: "ky", exportNames: ["KyInstance"] };

// A created Ky client has no import binding, so only its member declaration
// identifies it.
const isKyInstanceFactory = (
  callee: TSESTree.Node,
  context: RuleContext,
): boolean => {
  const member = unwrapHttpExpression(callee);
  if (member.type !== AST_NODE_TYPES.MemberExpression) return false;
  const name = getStaticPropertyName(member);
  return (
    name != null &&
    FACTORY_MEMBERS.has(name) &&
    matchMemberFromModule(member, context, KY_INSTANCE) === "match"
  );
};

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
        let { parent } = node;
        while (parent.type !== AST_NODE_TYPES.Program) {
          if (isFunction(parent)) return;
          ({ parent } = parent);
        }
        if (
          getHttpBindingKind(node.callee, context) !== "factory" &&
          !isKyInstanceFactory(node.callee, context)
        ) {
          return;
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
