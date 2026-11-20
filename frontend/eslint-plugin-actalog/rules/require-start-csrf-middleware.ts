import type { TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES, ASTUtils } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import type { RuleContext } from "../type-queries.ts";
import { isModuleExport } from "../type-queries.ts";
import {
  constValue,
  functionOwner,
  getHttpPropertyName,
  importedName,
} from "../utilities.ts";

const EMPTY_COUNT = 0;
const START_MODULE = "@tanstack/react-start";

const isCsrfFactory = (node: TSESTree.Node, context: RuleContext): boolean =>
  importedName(node, START_MODULE, context.sourceCode) ===
    "createCsrfMiddleware" ||
  isModuleExport(constValue(node, context.sourceCode), context, {
    moduleName: START_MODULE,
    exportName: "createCsrfMiddleware",
  });

const hasCsrfMiddleware = (
  expression: TSESTree.Node,
  context: RuleContext,
): boolean => {
  const { sourceCode } = context;
  const options = constValue(expression, sourceCode);
  if (options.type !== AST_NODE_TYPES.ObjectExpression) return false;
  const property = options.properties.findLast(
    (candidate) =>
      candidate.type === AST_NODE_TYPES.SpreadElement ||
      getHttpPropertyName(candidate) === "requestMiddleware",
  );
  if (property?.type !== AST_NODE_TYPES.Property) return false;
  const middlewares = constValue(property.value, sourceCode);
  if (middlewares.type !== AST_NODE_TYPES.ArrayExpression) return false;
  return middlewares.elements.some((element) => {
    if (element?.type !== AST_NODE_TYPES.Identifier) return false;
    const initializer = constValue(element, sourceCode);
    return (
      initializer.type === AST_NODE_TYPES.CallExpression &&
      isCsrfFactory(initializer.callee, context)
    );
  });
};

const hasCsrfCallback = (
  argument: TSESTree.Node | undefined,
  returns: TSESTree.ReturnStatement[],
  context: RuleContext,
): boolean => {
  if (argument == null) return false;
  const callback = constValue(argument, context.sourceCode);
  if (!ASTUtils.isFunction(callback)) return false;
  if (callback.body.type !== AST_NODE_TYPES.BlockStatement) {
    return hasCsrfMiddleware(callback.body, context);
  }
  const ownReturns = returns.filter((node) => functionOwner(node) === callback);
  return (
    ownReturns.length > EMPTY_COUNT &&
    ownReturns.every(
      (node) =>
        node.argument != null && hasCsrfMiddleware(node.argument, context),
    )
  );
};

export default defineRule({
  meta: {
    docs: { description: "Keep CSRF protection in custom Start middleware." },
    messages: {
      missing:
        "This createStart callback omits CSRF middleware, so cross-site requests can run server functions. Add a createCsrfMiddleware binding before app bindings: `const csrf = createCsrfMiddleware(); createStart(() => ({ requestMiddleware: [csrf, appBindingsMiddleware] }));`.",
    },
  },
  create(context) {
    const starts: TSESTree.CallExpression[] = [];
    const returns: TSESTree.ReturnStatement[] = [];
    return {
      CallExpression(node) {
        if (
          importedName(node.callee, START_MODULE, context.sourceCode) ===
          "createStart"
        ) {
          starts.push(node);
        }
      },
      ReturnStatement(node) {
        returns.push(node);
      },
      "Program:exit"() {
        for (const start of starts) {
          const [argument] = start.arguments;
          if (!hasCsrfCallback(argument, returns, context)) {
            context.report({ node: start, messageId: "missing" });
          }
        }
      },
    };
  },
});
