import type { TSESLint, TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES, ASTUtils } from "@typescript-eslint/utils";

import { constValue, getReferencedVariable } from "../binding-resolution.ts";
import { defineRule } from "../define-rule.ts";
import type { RuleContext } from "../module-symbols.ts";
import { doesReferToModuleExport } from "../module-symbols.ts";
import { functionOwner, isTestFile } from "../utilities.ts";

const TEST_APIS = [
  { moduleName: "vitest", exportName: "test" },
  { moduleName: "vitest", exportName: "it" },
] as const;

const isGlobalTestApi = (node: TSESTree.Node, context: RuleContext): boolean =>
  node.type === AST_NODE_TYPES.Identifier &&
  (node.name === "it" || node.name === "test") &&
  (getReferencedVariable(node, context.sourceCode)?.defs.length ?? 0) === 0;

const isVitestTestApi = (node: TSESTree.Node, context: RuleContext): boolean =>
  TEST_APIS.some((target) => doesReferToModuleExport(node, context, target));

const isTestApiCallChain = (
  expression: TSESTree.Expression | TSESTree.Super,
  context: RuleContext,
  seen = new Set<TSESLint.Scope.Variable>(),
): boolean => {
  const node = constValue(expression, context.sourceCode, seen);
  if (node.type === AST_NODE_TYPES.CallExpression) {
    return isTestApiCallChain(node.callee, context, seen);
  }
  if (isVitestTestApi(node, context)) return true;
  if (node.type === AST_NODE_TYPES.MemberExpression) {
    return isTestApiCallChain(node.object, context, seen);
  }
  return isGlobalTestApi(node, context);
};

const getEnclosingTestApi = (
  node: TSESTree.ReturnStatement,
  context: RuleContext,
): string | null => {
  const owner = functionOwner(node);
  if (
    !ASTUtils.isFunction(owner) ||
    owner.type === AST_NODE_TYPES.FunctionDeclaration
  ) {
    return null;
  }
  const call = owner.parent;
  if (call.type !== AST_NODE_TYPES.CallExpression) return null;
  const callback = call.arguments.find((argument) =>
    ASTUtils.isFunction(argument),
  );
  return callback === owner &&
    (call.parent.type !== AST_NODE_TYPES.CallExpression ||
      call.parent.callee !== call) &&
    isTestApiCallChain(call.callee, context)
    ? context.sourceCode.getText(call.callee)
    : null;
};

const getCallArgument = (
  node: TSESTree.Expression | TSESTree.PrivateIdentifier,
  sourceCode: TSESLint.SourceCode,
): string => {
  const expression = sourceCode.getText(node);
  return node.type === AST_NODE_TYPES.SequenceExpression
    ? `(${expression})`
    : expression;
};

const getInstanceofCondition = (
  test: TSESTree.BinaryExpression,
  sourceCode: TSESLint.SourceCode,
  isNegated: boolean,
): string => {
  if (
    test.right.type !== AST_NODE_TYPES.Identifier ||
    ![
      "Array",
      "Function",
      "String",
      "Number",
      "Boolean",
      "BigInt",
      "Symbol",
    ].includes(test.right.name)
  ) {
    const expression = sourceCode.getText(test);
    return isNegated ? expression : `!(${expression})`;
  }
  if (test.right.name === "Array") {
    const operand = getCallArgument(test.left, sourceCode);
    return `${isNegated ? "" : "!"}Array.isArray(${operand})`;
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
  return `typeof ${operand} ${isNegated ? "===" : "!=="} "${test.right.name.toLowerCase()}"`;
};

const getGuardAssertion = (
  test: TSESTree.Expression,
  sourceCode: TSESLint.SourceCode,
): string => {
  const isNegated =
    test.type === AST_NODE_TYPES.UnaryExpression && test.operator === "!";
  const condition = isNegated ? test.argument : test;
  if (
    condition.type === AST_NODE_TYPES.BinaryExpression &&
    condition.operator === "instanceof"
  ) {
    return `expect.assert(${getInstanceofCondition(condition, sourceCode, isNegated)})`;
  }
  if (isNegated && condition.type === AST_NODE_TYPES.Identifier) {
    return `expect(${condition.name}).toBeTruthy()`;
  }
  return `expect(${getCallArgument(test, sourceCode)}).toBeFalsy()`;
};

export default defineRule({
  meta: {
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
    return {
      "IfStatement > ReturnStatement.consequent, IfStatement > BlockStatement.consequent > ReturnStatement"(
        node: TSESTree.ReturnStatement,
      ) {
        if (node.argument != null) return;
        const { parent } = node;
        const ifStatement =
          parent.type === AST_NODE_TYPES.BlockStatement
            ? parent.parent
            : parent;
        if (ifStatement.type !== AST_NODE_TYPES.IfStatement) return;
        const testApi = getEnclosingTestApi(node, context);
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
