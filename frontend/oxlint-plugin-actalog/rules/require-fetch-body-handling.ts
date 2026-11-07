import type { ESTree, SourceCode, Variable } from "@oxlint/plugins";
import { defineRule } from "@oxlint/plugins";

import {
  functionOwner,
  getReferencedVariable,
  getStaticPropertyName,
  importedName,
  isGlobal,
  isWithin,
  unwrapExpression,
} from "../utilities.ts";

const EMPTY_COUNT = 0;
const BODY_METHODS = new Set([
  "json",
  "text",
  "arrayBuffer",
  "blob",
  "formData",
  "bytes",
]);
interface ResponseBinding {
  node: ESTree.VariableDeclarator;
  owner: ESTree.Node;
  isWrapped: boolean;
  statuses: ESTree.Node[];
  handled: ESTree.Node[];
}

const isWrappedFetch = (
  call: ESTree.CallExpression,
  sourceCode: SourceCode,
): boolean => {
  const callee = unwrapExpression(call.callee);
  if (
    callee.type !== "MemberExpression" ||
    getStaticPropertyName(callee) !== "fromPromise" ||
    importedName(callee.object, "neverthrow", sourceCode) !== "ResultAsync"
  ) {
    return false;
  }
  const [argument] = call.arguments;
  return (
    argument?.type === "CallExpression" &&
    isGlobal(argument.callee, "fetch", sourceCode)
  );
};

const fetchKind = (
  expression: ESTree.Node,
  sourceCode: SourceCode,
): "direct" | "wrapped" | null => {
  const node = unwrapExpression(expression);
  if (node.type !== "AwaitExpression") return null;
  const call = unwrapExpression(node.argument);
  if (call.type !== "CallExpression") return null;
  if (isGlobal(call.callee, "fetch", sourceCode)) return "direct";
  return isWrappedFetch(call, sourceCode) ? "wrapped" : null;
};

const responseBinding = (
  expression: ESTree.Node,
  bindings: Map<Variable, ResponseBinding>,
  sourceCode: SourceCode,
): ResponseBinding | null => {
  const node = unwrapExpression(expression);
  const isWrapped =
    node.type === "MemberExpression" && getStaticPropertyName(node) === "value";
  const identifier = isWrapped ? node.object : node;
  if (identifier.type !== "Identifier") return null;
  const variable = getReferencedVariable(identifier, sourceCode);
  const binding = variable == null ? null : bindings.get(variable);
  return binding?.isWrapped === isWrapped &&
    binding.owner === functionOwner(expression)
    ? binding
    : null;
};

const hasExitCleanup = (
  node: ESTree.Node,
  binding: ResponseBinding,
): boolean => {
  let ancestor = node.parent;
  while (ancestor != null && ancestor !== binding.owner) {
    if (ancestor.type === "TryStatement") {
      const { finalizer } = ancestor;
      if (
        finalizer != null &&
        binding.handled.some((handled) => isWithin(handled, finalizer))
      ) {
        return true;
      }
    }
    ancestor = ancestor.parent;
  }
  return false;
};

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Check fetch status and release response bodies." },
    messages: {
      unhandled:
        "This fetch response body is not handled on an exit path, so its connection and buffer can stay allocated until garbage collection. Read, transfer, or cancel the response before exit: `await response.body?.cancel();`.",
      bodyBeforeStatus:
        "This fetch response body is read before its status, so an error response can allocate a large body before rejection. Check status first: `if (!response.ok) { await response.body?.cancel(); return; } const body = await response.json();`.",
    },
  },
  create(context) {
    const bindings = new Map<Variable, ResponseBinding>();
    const members: ESTree.MemberExpression[] = [];
    const calls: ESTree.CallExpression[] = [];
    const returns: ESTree.ReturnStatement[] = [];
    const guards: ESTree.IfStatement[] = [];
    const trackStatus = (member: ESTree.MemberExpression) => {
      const name = getStaticPropertyName(member);
      if (name === "ok" || name === "status") {
        responseBinding(
          member.object,
          bindings,
          context.sourceCode,
        )?.statuses.push(member);
      }
    };
    const trackReturn = (statement: ESTree.ReturnStatement) => {
      if (statement.argument != null) {
        responseBinding(
          statement.argument,
          bindings,
          context.sourceCode,
        )?.handled.push(statement);
      }
    };
    const trackCancellation = (
      call: ESTree.CallExpression,
      callee: ESTree.MemberExpression,
    ) => {
      const name = getStaticPropertyName(callee);
      const body = unwrapExpression(callee.object);
      if (
        name === "cancel" &&
        body.type === "MemberExpression" &&
        getStaticPropertyName(body) === "body"
      ) {
        responseBinding(
          body.object,
          bindings,
          context.sourceCode,
        )?.handled.push(call);
      }
    };
    const trackCall = (call: ESTree.CallExpression) => {
      for (const argument of call.arguments) {
        responseBinding(argument, bindings, context.sourceCode)?.handled.push(
          call,
        );
      }
      const callee = unwrapExpression(call.callee);
      if (callee.type !== "MemberExpression") return;
      const name = getStaticPropertyName(callee);
      trackCancellation(call, callee);
      if (name == null || !BODY_METHODS.has(name)) return;
      const binding = responseBinding(
        callee.object,
        bindings,
        context.sourceCode,
      );
      if (binding == null) return;
      binding.handled.push(call);
      if (
        binding.statuses.every((status) => {
          const [statusStart] = status.range;
          const [callStart] = call.range;
          return statusStart >= callStart;
        })
      ) {
        context.report({ node: call, messageId: "bodyBeforeStatus" });
      }
    };
    const reportGuardExits = (guard: ESTree.IfStatement) => {
      const test = unwrapExpression(guard.test);
      if (test.type !== "UnaryExpression" || test.operator !== "!") return;
      const condition = unwrapExpression(test.argument);
      if (
        condition.type !== "MemberExpression" ||
        getStaticPropertyName(condition) !== "ok"
      ) {
        return;
      }
      const binding = responseBinding(
        condition.object,
        bindings,
        context.sourceCode,
      );
      if (
        binding == null ||
        binding.handled.length === EMPTY_COUNT ||
        binding.handled.some((handled) => isWithin(handled, guard.consequent))
      ) {
        return;
      }
      reportReturns(guard.consequent, binding);
    };
    const reportReturns = (
      consequent: ESTree.Node,
      binding: ResponseBinding,
    ) => {
      for (const statement of returns) {
        if (
          isWithin(statement, consequent) &&
          functionOwner(statement) === binding.owner &&
          !hasExitCleanup(statement, binding)
        ) {
          context.report({ node: statement, messageId: "unhandled" });
        }
      }
    };
    return {
      VariableDeclarator(node) {
        if (node.id.type !== "Identifier" || node.init == null) return;
        const kind = fetchKind(node.init, context.sourceCode);
        if (kind == null) return;
        const [variable] = context.sourceCode.getDeclaredVariables(node);
        if (variable != null) {
          bindings.set(variable, {
            node,
            owner: functionOwner(node),
            isWrapped: kind === "wrapped",
            statuses: [],
            handled: [],
          });
        }
      },
      MemberExpression(node) {
        members.push(node);
      },
      CallExpression(node) {
        calls.push(node);
      },
      ReturnStatement(node) {
        returns.push(node);
      },
      IfStatement(node) {
        guards.push(node);
      },
      "Program:exit"() {
        for (const member of members) trackStatus(member);
        for (const call of calls) trackCall(call);
        for (const statement of returns) trackReturn(statement);
        for (const binding of bindings.values()) {
          if (binding.handled.length === EMPTY_COUNT) {
            context.report({ node: binding.node, messageId: "unhandled" });
          }
        }
        for (const guard of guards) reportGuardExits(guard);
      },
    };
  },
});
