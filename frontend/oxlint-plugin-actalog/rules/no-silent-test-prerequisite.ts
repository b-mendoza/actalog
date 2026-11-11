import type { ESTree, SourceCode, Variable } from "@oxlint/plugins";
import { defineRule } from "@oxlint/plugins";

import {
  getImportName,
  getReferencedVariable,
  isFunction,
  isTestFile,
} from "../utilities.ts";

type TestApi = "it" | "test";
type TestCallback = ESTree.ArrowFunctionExpression | ESTree.Function;

const NO_DEFINITIONS = 0;

const isTestApiName = (name: string): name is TestApi =>
  name === "it" || name === "test";

const getVitestTestApiImport = (variable: Variable): TestApi | null => {
  for (const definition of variable.defs) {
    const importedName = getImportName(definition, "vitest");
    if (importedName != null && isTestApiName(importedName)) {
      return importedName;
    }
  }
  return null;
};

const getVitestTestApiReference = (
  node: ESTree.IdentifierReference,
  sourceCode: SourceCode,
): TestApi | null => {
  const variable = getReferencedVariable(node, sourceCode);
  if (variable != null && variable.defs.length !== NO_DEFINITIONS) {
    return getVitestTestApiImport(variable);
  }
  return isTestApiName(node.name) ? node.name : null;
};

const getTestApiCallChain = (
  node: ESTree.Expression | ESTree.Super,
  sourceCode: SourceCode,
): TestApi | null => {
  if (node.type === "Identifier") {
    return getVitestTestApiReference(node, sourceCode);
  }
  if (node.type === "CallExpression") {
    return getTestApiCallChain(node.callee, sourceCode);
  }
  if (node.type !== "MemberExpression") return null;
  return getTestApiCallChain(node.object, sourceCode);
};

const getTestCallback = (node: ESTree.CallExpression): TestCallback | null =>
  node.arguments.find(
    (argument): argument is TestCallback =>
      argument.type === "ArrowFunctionExpression" ||
      argument.type === "FunctionExpression",
  ) ?? null;

const getEnclosingTestApi = (
  node: ESTree.ReturnStatement,
  callbacks: WeakMap<TestCallback, string>,
): string | null => {
  let current: ESTree.Node | null = node.parent;
  while (current != null) {
    if (isFunction(current)) return callbacks.get(current) ?? null;
    current = current.parent;
  }
  return null;
};

const isInstanceof = (
  node: ESTree.Expression,
): node is ESTree.BinaryExpression =>
  node.type === "BinaryExpression" && node.operator === "instanceof";

const getCallArgument = (
  node: ESTree.Expression,
  sourceCode: SourceCode,
): string => {
  const expression = sourceCode.getText(node);
  return node.type === "SequenceExpression" ? `(${expression})` : expression;
};

const getBuiltinInstanceofAssertion = (
  test: ESTree.BinaryExpression,
  sourceCode: SourceCode,
  isNegated: boolean,
): string | null => {
  if (test.right.type !== "Identifier") return null;
  if (test.right.name === "Array") {
    const operand = getCallArgument(test.left, sourceCode);
    return `expect.assert(${isNegated ? "" : "!"}Array.isArray(${operand}))`;
  }
  if (
    !["Function", "String", "Number", "Boolean", "BigInt", "Symbol"].includes(
      test.right.name,
    )
  ) {
    return null;
  }
  const requiresGrouping = [
    "ArrowFunctionExpression",
    "AssignmentExpression",
    "BinaryExpression",
    "ConditionalExpression",
    "LogicalExpression",
    "PrivateInExpression",
    "SequenceExpression",
    "TSAsExpression",
    "TSSatisfiesExpression",
    "YieldExpression",
  ].includes(test.left.type);
  const left = sourceCode.getText(test.left);
  const operand = requiresGrouping ? `(${left})` : left;
  return `expect.assert(typeof ${operand} ${isNegated ? "===" : "!=="} "${test.right.name.toLowerCase()}")`;
};

const getInstanceofAssertion = (
  test: ESTree.BinaryExpression,
  sourceCode: SourceCode,
  isNegated: boolean,
): string => {
  const builtinAssertion = getBuiltinInstanceofAssertion(
    test,
    sourceCode,
    isNegated,
  );
  if (builtinAssertion != null) return builtinAssertion;
  const expression = sourceCode.getText(test);
  return isNegated
    ? `expect.assert(${expression})`
    : `expect.assert(!(${expression}))`;
};

const getGuardAssertion = (
  test: ESTree.Expression,
  sourceCode: SourceCode,
): string => {
  if (isInstanceof(test)) {
    return getInstanceofAssertion(test, sourceCode, false);
  }
  if (
    test.type === "UnaryExpression" &&
    test.operator === "!" &&
    isInstanceof(test.argument)
  ) {
    return getInstanceofAssertion(test.argument, sourceCode, true);
  }
  if (
    test.type === "UnaryExpression" &&
    test.operator === "!" &&
    test.argument.type === "Identifier"
  ) {
    return `expect(${test.argument.name}).toBeTruthy()`;
  }
  return `expect(${getCallArgument(test, sourceCode)}).toBeFalsy()`;
};

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Disallow silent prerequisite guards in test callbacks.",
    },
    messages: {
      silentPrerequisiteGuard:
        "The `{{ guard }}` test prerequisite guard uses a bare `return` in `{{ testApi }}`. This return makes the test pass without its behavior assertions. Replace the `if` statement with `{{ assertion }}`. When the `if` statement has an `else` branch, keep the statements of that branch after the assertion. Then continue the test. Import `expect` from `vitest` when the test file does not import it.",
    },
  },
  create(context) {
    if (!isTestFile(context.filename)) return {};
    const testCallbacks = new WeakMap<TestCallback, string>();

    return {
      CallExpression(node) {
        const chain = getTestApiCallChain(node.callee, context.sourceCode);
        if (chain == null) return;
        if (
          node.parent.type === "CallExpression" &&
          node.parent.callee === node
        ) {
          return;
        }
        const callback = getTestCallback(node);
        if (callback == null) return;
        testCallbacks.set(callback, context.sourceCode.getText(node.callee));
      },
      ReturnStatement(node) {
        if (node.argument != null) return;
        const consequent =
          node.parent.type === "BlockStatement" ? node.parent : node;
        const ifStatement = consequent.parent;
        if (
          ifStatement.type !== "IfStatement" ||
          ifStatement.consequent !== consequent
        ) {
          return;
        }
        const testApi = getEnclosingTestApi(node, testCallbacks);
        if (testApi == null) return;
        context.report({
          node,
          messageId: "silentPrerequisiteGuard",
          data: {
            assertion: getGuardAssertion(ifStatement.test, context.sourceCode),
            guard: context.sourceCode.getText(ifStatement.test),
            testApi,
          },
        });
      },
    };
  },
});
