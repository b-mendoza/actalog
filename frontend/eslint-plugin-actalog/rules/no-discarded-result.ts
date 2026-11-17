import type { TSESLint, TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import {
  getImportName,
  getReferencedVariable,
  getStaticPropertyName,
  unwrapExpression,
} from "../utilities.ts";

const RESULT_FACTORIES = new Set([
  "err",
  "errAsync",
  "ok",
  "okAsync",
  "Result.combine",
  "ResultAsync.combine",
  "ResultAsync.fromPromise",
  "ResultAsync.fromSafePromise",
  "safeTry",
]);
const RESULT_METHODS = new Set([
  "andThen",
  "andThrough",
  "andTee",
  "asyncAndThen",
  "asyncAndThrough",
  "asyncMap",
  "map",
  "mapErr",
  "orElse",
  "orTee",
]);

const getNeverthrowReference = (
  node: Extract<TSESTree.Node, { type: "Identifier" }>,
  sourceCode: TSESLint.SourceCode,
): string | null => {
  const binding = getReferencedVariable(node, sourceCode);
  return (
    (binding?.defs ?? [])
      .map((definition) => getImportName(definition, "neverthrow"))
      .find((api) => api != null) ?? null
  );
};

const getNeverthrowApi = (
  node: TSESTree.Node,
  sourceCode: TSESLint.SourceCode,
): string | null => {
  const expression = unwrapExpression(node);
  if (expression.type === AST_NODE_TYPES.Identifier) {
    return getNeverthrowReference(expression, sourceCode);
  }
  if (expression.type !== AST_NODE_TYPES.MemberExpression) return null;
  const owner = getNeverthrowApi(expression.object, sourceCode);
  const property = getStaticPropertyName(expression);
  if (owner == null || property == null) return null;
  return owner === "*" ? property : `${owner}.${property}`;
};

const unwrapDiscardedExpression = (node: TSESTree.Node): TSESTree.Node => {
  let expression = unwrapExpression(node);
  while (
    expression.type === AST_NODE_TYPES.AwaitExpression ||
    (expression.type === AST_NODE_TYPES.UnaryExpression &&
      expression.operator === "void")
  ) {
    expression = unwrapExpression(expression.argument);
  }
  return expression;
};

const getThrowableFactorySource = (
  callee: TSESTree.CallExpression,
  sourceCode: TSESLint.SourceCode,
): string | null => {
  const factory = getNeverthrowApi(callee.callee, sourceCode);
  return factory === "Result.fromThrowable" ||
    factory === "ResultAsync.fromThrowable"
    ? sourceCode.getText(callee.callee)
    : null;
};

const getResultSource = (
  node: TSESTree.Node,
  sourceCode: TSESLint.SourceCode,
): string | null => {
  const expression = unwrapDiscardedExpression(node);
  if (expression.type !== AST_NODE_TYPES.CallExpression) return null;
  const callee = unwrapExpression(expression.callee);
  const api = getNeverthrowApi(callee, sourceCode);
  if (api != null && RESULT_FACTORIES.has(api)) {
    return sourceCode.getText(callee);
  }
  if (callee.type === AST_NODE_TYPES.CallExpression) {
    return getThrowableFactorySource(callee, sourceCode);
  }
  return callee.type === AST_NODE_TYPES.MemberExpression &&
    RESULT_METHODS.has(getStaticPropertyName(callee) ?? "")
    ? getResultSource(callee.object, sourceCode)
    : null;
};

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Require handling of discarded neverthrow results.",
    },
    messages: {
      discardedResult:
        "`{{ source }}` discards a neverthrow result. Assign the result and check `isErr()`. Throw or return the error at the boundary: `const result = await operation(); if (result.isErr()) { throw result.error; } return result.value;`.",
    },
  },
  create(context) {
    return {
      ExpressionStatement(node) {
        // shortcut: user function results need type information, not name guesses.
        const source = getResultSource(node.expression, context.sourceCode);
        if (source == null) return;
        context.report({
          node,
          messageId: "discardedResult",
          data: { source },
        });
      },
    };
  },
});
