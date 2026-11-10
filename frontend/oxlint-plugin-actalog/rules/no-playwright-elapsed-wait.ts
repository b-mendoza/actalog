import type { ESTree, SourceCode } from "@oxlint/plugins";
import { defineRule } from "@oxlint/plugins";

import {
  constValue,
  functionOwner,
  getReferencedVariable,
  getStaticPropertyName,
  isFunction,
  isGlobal,
  isWithin,
} from "../utilities.ts";

const isClockRead = (
  node: ESTree.MemberExpression,
  sourceCode: SourceCode,
): boolean =>
  getStaticPropertyName(node) === "now" &&
  (isGlobal(node.object, "Date", sourceCode) ||
    isGlobal(node.object, "performance", sourceCode));

const isResolveParameter = (
  resolver: Extract<ESTree.Node, { type: "Identifier" }>,
  owner: ESTree.ArrowFunctionExpression | ESTree.Function,
  sourceCode: SourceCode,
): boolean => {
  const variable = getReferencedVariable(resolver, sourceCode);
  const [parameter] = owner.params;
  return (
    variable?.defs.some(
      (definition) =>
        definition.type === "Parameter" &&
        definition.node === owner &&
        definition.name === parameter,
    ) === true
  );
};

const awaitedPromise = (
  node: ESTree.Node,
  sourceCode: SourceCode,
): ESTree.NewExpression | null => {
  if (
    node.type !== "NewExpression" ||
    !isGlobal(node.callee, "Promise", sourceCode)
  ) {
    return null;
  }
  return node.parent.type === "AwaitExpression" ? node : null;
};

const getResolverSleep = (
  call: ESTree.CallExpression,
  sourceCode: SourceCode,
): ESTree.NewExpression | null => {
  if (!isGlobal(call.callee, "setTimeout", sourceCode)) return null;
  const [resolver] = call.arguments;
  const owner = functionOwner(call);
  if (
    !isFunction(owner) ||
    resolver?.type !== "Identifier" ||
    !isResolveParameter(resolver, owner, sourceCode)
  ) {
    return null;
  }
  return awaitedPromise(owner.parent, sourceCode);
};

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Reject elapsed-time waits in Playwright tests." },
    messages: {
      elapsed:
        'This elapsed-time wait does not prove that the app finished its work, so the test can pass too early. Install the Playwright clock before navigation and advance it by the duration of the app timer. Declare that duration as a named constant in the test file, such as `const APP_SETTLE_TIME_MS = 2500;`. Then use `await page.clock.install(); await page.goto("/"); await page.clock.runFor(APP_SETTLE_TIME_MS);`. Or wait for an observable app signal.',
    },
  },
  create(context) {
    const waits: ESTree.CallExpression[] = [];
    const clockReads: ESTree.MemberExpression[] = [];
    return {
      MemberExpression(node) {
        if (isClockRead(node, context.sourceCode)) clockReads.push(node);
      },
      CallExpression(node) {
        const method = getStaticPropertyName(node.callee);
        if (method === "waitForTimeout") {
          context.report({ node, messageId: "elapsed" });
        } else if (method === "waitForFunction") waits.push(node);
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
