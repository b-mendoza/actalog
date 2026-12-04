import type { TSESLint, TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES, ASTUtils } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import type { RuleContext } from "../type-queries.ts";
import { getMemberName, matchTypeMemberFromModule } from "../type-queries.ts";
import {
  constValue,
  firstParameterOwner,
  functionOwner,
  getReferencedVariable,
  getStaticPropertyName,
  isGlobal,
  isWithin,
  unwrapExpression,
} from "../utilities.ts";

const PLAYWRIGHT_WAIT_TARGETS = {
  moduleName: "@playwright/test",
  exportNames: ["Frame", "Page"],
};

const getPlaywrightWaitMethod = (
  node: TSESTree.CallExpression,
  context: RuleContext,
): "waitForFunction" | "waitForTimeout" | null => {
  const callee = unwrapExpression(node.callee);
  if (callee.type !== AST_NODE_TYPES.MemberExpression) return null;
  const method = getMemberName(callee, context);
  if (method !== "waitForTimeout" && method !== "waitForFunction") return null;
  return matchTypeMemberFromModule(callee.object, context, {
    ...PLAYWRIGHT_WAIT_TARGETS,
    memberName: method,
  }) === "no-match"
    ? null
    : method;
};

const isClockRead = (
  node: TSESTree.MemberExpression,
  sourceCode: TSESLint.SourceCode,
): boolean =>
  getStaticPropertyName(node) === "now" &&
  (isGlobal(node.object, "Date", sourceCode) ||
    isGlobal(node.object, "performance", sourceCode));

const awaitedPromise = (
  node: TSESTree.Node,
  sourceCode: TSESLint.SourceCode,
): TSESTree.NewExpression | null => {
  if (
    node.type !== AST_NODE_TYPES.NewExpression ||
    !isGlobal(node.callee, "Promise", sourceCode)
  ) {
    return null;
  }
  return node.parent.type === AST_NODE_TYPES.AwaitExpression ? node : null;
};

const getResolverSleep = (
  call: TSESTree.CallExpression,
  sourceCode: TSESLint.SourceCode,
): TSESTree.NewExpression | null => {
  if (!isGlobal(call.callee, "setTimeout", sourceCode)) return null;
  const [resolver] = call.arguments;
  const owner = functionOwner(call);
  if (
    !ASTUtils.isFunction(owner) ||
    resolver?.type !== AST_NODE_TYPES.Identifier
  ) {
    return null;
  }
  const variable = getReferencedVariable(resolver, sourceCode);
  return variable?.defs.some(
    (definition) => firstParameterOwner(definition) === owner,
  ) === true
    ? awaitedPromise(owner.parent, sourceCode)
    : null;
};

export default defineRule({
  meta: {
    docs: { description: "Reject elapsed-time waits in Playwright tests." },
    messages: {
      elapsed:
        'This elapsed-time wait does not prove that the app finished its work, so the test can pass too early. Install the Playwright clock before navigation and advance it by the duration of the app timer. Declare that duration as a named constant in the test file, such as `const APP_SETTLE_TIME_MS = 2500;`. Then use `await page.clock.install(); await page.goto("/"); await page.clock.runFor(APP_SETTLE_TIME_MS);`. Or wait for an observable app signal.',
    },
  },
  create(context) {
    const waits: TSESTree.CallExpression[] = [];
    const clockReads: TSESTree.MemberExpression[] = [];
    return {
      MemberExpression(node) {
        if (isClockRead(node, context.sourceCode)) clockReads.push(node);
      },
      CallExpression(node) {
        const method = getPlaywrightWaitMethod(node, context);
        if (method === "waitForTimeout") {
          context.report({ node, messageId: "elapsed" });
        } else if (method === "waitForFunction") {
          waits.push(node);
        }
        const sleep = getResolverSleep(node, context.sourceCode);
        if (sleep != null) {
          context.report({ node: sleep, messageId: "elapsed" });
        }
      },
      "Program:exit"() {
        for (const wait of waits) {
          const [argument] = wait.arguments;
          if (argument == null) continue;
          const predicate = constValue(argument, context.sourceCode);
          if (clockReads.some((read) => isWithin(read, predicate))) {
            context.report({ node: wait, messageId: "elapsed" });
          }
        }
      },
    };
  },
});
