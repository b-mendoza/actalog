import type { ESTree, SourceCode } from "@oxlint/plugins";
import { defineRule } from "@oxlint/plugins";

import {
  constValue,
  functionOwner,
  getHttpPropertyName,
  importedName,
  isFunction,
} from "../utilities.ts";

const EMPTY_COUNT = 0;
const START_MODULE = "@tanstack/react-start";

const hasCsrfMiddleware = (
  expression: ESTree.Node,
  sourceCode: SourceCode,
): boolean => {
  const options = constValue(expression, sourceCode);
  if (options.type !== "ObjectExpression") return false;
  const property = options.properties.findLast(
    (candidate) =>
      candidate.type === "SpreadElement" ||
      getHttpPropertyName(candidate) === "requestMiddleware",
  );
  if (property?.type !== "Property") return false;
  const middlewares = constValue(property.value, sourceCode);
  if (middlewares.type !== "ArrayExpression") return false;
  return middlewares.elements.some((element) => {
    if (element?.type !== "Identifier") return false;
    const initializer = constValue(element, sourceCode);
    return (
      initializer.type === "CallExpression" &&
      importedName(initializer.callee, START_MODULE, sourceCode) ===
        "createCsrfMiddleware"
    );
  });
};

const callbackResults = (
  argument: ESTree.Node | undefined,
  returns: ESTree.ReturnStatement[],
  sourceCode: SourceCode,
): Array<ESTree.Node | null> => {
  if (argument == null) return [];
  const callback = constValue(argument, sourceCode);
  if (!isFunction(callback) || callback.body == null) return [];
  if (callback.body.type !== "BlockStatement") return [callback.body];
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
    const starts: ESTree.CallExpression[] = [];
    const returns: ESTree.ReturnStatement[] = [];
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
              (result) =>
                result == null ||
                !hasCsrfMiddleware(result, context.sourceCode),
            )
          ) {
            context.report({ node: start, messageId: "missing" });
          }
        }
      },
    };
  },
});
