import type { TSESLint, TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import type { RuleContext } from "../type-queries.ts";
import { isModuleExport } from "../type-queries.ts";
import {
  constValue,
  functionOwner,
  getHttpPropertyName,
  importedName,
  isFunction,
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

const callbackResults = (
  argument: TSESTree.Node | undefined,
  returns: TSESTree.ReturnStatement[],
  sourceCode: TSESLint.SourceCode,
): Array<TSESTree.Node | null> => {
  if (argument == null) return [];
  const callback = constValue(argument, sourceCode);
  if (!isFunction(callback)) return [];
  if (callback.body.type !== AST_NODE_TYPES.BlockStatement) {
    return [callback.body];
  }
  return returns
    .filter((node) => functionOwner(node) === callback)
    .map((node) => node.argument);
};

export default defineRule({
  meta: {
    type: "problem",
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
          const results = callbackResults(
            argument,
            returns,
            context.sourceCode,
          );
          if (
            results.length === EMPTY_COUNT ||
            results.some(
              (result) => result == null || !hasCsrfMiddleware(result, context),
            )
          ) {
            context.report({ node: start, messageId: "missing" });
          }
        }
      },
    };
  },
});
