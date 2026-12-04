import type { TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES, ASTUtils } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import { compactSource, getHttpBindingKind } from "../http-bindings.ts";
import type { RuleContext } from "../type-queries.ts";
import {
  doesReferToModuleExport,
  getMemberName,
  matchTypeMemberFromModule,
} from "../type-queries.ts";
import {
  constValue,
  functionOwner,
  getReferencedVariable,
  isTestFile,
  unwrapHttpExpression,
} from "../utilities.ts";

const KY_INSTANCE = { moduleName: "ky", exportNames: ["KyInstance"] };
const HTTP_CLIENT_FACTORY = {
  moduleName: "#/shared/libs/ky/http-client.mod.server",
  exportName: "createHttpClient",
};

const isClientFactory = (
  expression: TSESTree.Node,
  context: RuleContext,
): boolean => {
  const callee = unwrapHttpExpression(expression);
  if (
    getHttpBindingKind(callee, context) === "factory" ||
    doesReferToModuleExport(callee, context, HTTP_CLIENT_FACTORY)
  ) {
    return true;
  }
  if (callee.type !== AST_NODE_TYPES.MemberExpression) return false;
  const memberName = getMemberName(callee, context);
  return (
    (memberName === "create" || memberName === "extend") &&
    matchTypeMemberFromModule(callee.object, context, {
      ...KY_INSTANCE,
      memberName,
    }) === "match"
  );
};

const getLocalFunction = (expression: TSESTree.Node, context: RuleContext) => {
  const { sourceCode } = context;
  const callee = constValue(expression, sourceCode);
  if (ASTUtils.isFunction(callee)) return callee;
  if (callee.type !== AST_NODE_TYPES.Identifier) return null;
  const variable = getReferencedVariable(callee, sourceCode);
  return (
    variable?.defs.find(
      ({ node }) => node.type === AST_NODE_TYPES.FunctionDeclaration,
    )?.node ?? null
  );
};

export default defineRule({
  meta: {
    docs: { description: "Keep HTTP client creation inside request scope." },
    messages: {
      moduleClient:
        "`{{ source }}` creates an HTTP client at module scope. Create clients in `appBindingsMiddleware` for each request and read them with `getAppBindings()`.",
    },
  },
  create(context) {
    if (isTestFile(context.filename)) return {};
    const moduleCalls: TSESTree.CallExpression[] = [];
    const clientCreators = new Set<TSESTree.Node>();
    return {
      CallExpression(node) {
        const owner = functionOwner(node);
        if (owner.type === AST_NODE_TYPES.Program) {
          moduleCalls.push(node);
        } else if (isClientFactory(node.callee, context)) {
          clientCreators.add(owner);
        }
      },
      "Program:exit"() {
        for (const node of moduleCalls) {
          const wrapper = getLocalFunction(node.callee, context);
          if (
            !isClientFactory(node.callee, context) &&
            (wrapper == null || !clientCreators.has(wrapper))
          ) {
            continue;
          }
          context.report({
            node,
            messageId: "moduleClient",
            data: { source: compactSource(node.callee, context.sourceCode) },
          });
        }
      },
    };
  },
});
