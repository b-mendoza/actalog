import type { TSESLint, TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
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
  node: TSESTree.VariableDeclarator;
  owner: TSESTree.Node;
  isWrapped: boolean;
  statuses: TSESTree.Node[];
  handled: TSESTree.Node[];
}

const isWrappedFetch = (
  call: TSESTree.CallExpression,
  sourceCode: TSESLint.SourceCode,
): boolean => {
  const callee = unwrapExpression(call.callee);
  if (
    callee.type !== AST_NODE_TYPES.MemberExpression ||
    getStaticPropertyName(callee) !== "fromPromise" ||
    importedName(callee.object, "neverthrow", sourceCode) !== "ResultAsync"
  ) {
    return false;
  }
  const [argument] = call.arguments;
  return (
    argument?.type === AST_NODE_TYPES.CallExpression &&
    isGlobal(argument.callee, "fetch", sourceCode)
  );
};

const fetchKind = (
  expression: TSESTree.Node,
  sourceCode: TSESLint.SourceCode,
): "direct" | "wrapped" | null => {
  const node = unwrapExpression(expression);
  if (node.type !== AST_NODE_TYPES.AwaitExpression) return null;
  const call = unwrapExpression(node.argument);
  if (call.type !== AST_NODE_TYPES.CallExpression) return null;
  if (isGlobal(call.callee, "fetch", sourceCode)) return "direct";
  return isWrappedFetch(call, sourceCode) ? "wrapped" : null;
};

const responseBinding = (
  expression: TSESTree.Node,
  bindings: Map<TSESLint.Scope.Variable, ResponseBinding>,
  sourceCode: TSESLint.SourceCode,
): ResponseBinding | null => {
  const node = unwrapExpression(expression);
  const isWrapped =
    node.type === AST_NODE_TYPES.MemberExpression &&
    getStaticPropertyName(node) === "value";
  const identifier = isWrapped ? node.object : node;
  if (identifier.type !== AST_NODE_TYPES.Identifier) return null;
  const variable = getReferencedVariable(identifier, sourceCode);
  const binding = variable == null ? null : bindings.get(variable);
  return binding?.isWrapped === isWrapped &&
    binding.owner === functionOwner(expression)
    ? binding
    : null;
};

const hasExitCleanup = (
  node: TSESTree.Node,
  binding: ResponseBinding,
): boolean => {
  let ancestor = node.parent;
  while (ancestor != null && ancestor !== binding.owner) {
    if (ancestor.type === AST_NODE_TYPES.TryStatement) {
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
    const bindings = new Map<TSESLint.Scope.Variable, ResponseBinding>();
    const members: TSESTree.MemberExpression[] = [];
    const calls: TSESTree.CallExpression[] = [];
    const returns: TSESTree.ReturnStatement[] = [];
    const guards: TSESTree.IfStatement[] = [];
    const trackStatus = (member: TSESTree.MemberExpression) => {
      const name = getStaticPropertyName(member);
      if (name === "ok" || name === "status") {
        responseBinding(
          member.object,
          bindings,
          context.sourceCode,
        )?.statuses.push(member);
      }
    };
    const trackReturn = (statement: TSESTree.ReturnStatement) => {
      if (statement.argument != null) {
        responseBinding(
          statement.argument,
          bindings,
          context.sourceCode,
        )?.handled.push(statement);
      }
    };
    const trackCancellation = (
      call: TSESTree.CallExpression,
      callee: TSESTree.MemberExpression,
    ) => {
      const name = getStaticPropertyName(callee);
      const body = unwrapExpression(callee.object);
      if (
        name === "cancel" &&
        body.type === AST_NODE_TYPES.MemberExpression &&
        getStaticPropertyName(body) === "body"
      ) {
        responseBinding(
          body.object,
          bindings,
          context.sourceCode,
        )?.handled.push(call);
      }
    };
    const trackCall = (call: TSESTree.CallExpression) => {
      for (const argument of call.arguments) {
        responseBinding(argument, bindings, context.sourceCode)?.handled.push(
          call,
        );
      }
      const callee = unwrapExpression(call.callee);
      if (callee.type !== AST_NODE_TYPES.MemberExpression) return;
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
    const reportGuardExits = (guard: TSESTree.IfStatement) => {
      const test = unwrapExpression(guard.test);
      if (
        test.type !== AST_NODE_TYPES.UnaryExpression ||
        test.operator !== "!"
      ) {
        return;
      }
      const condition = unwrapExpression(test.argument);
      if (
        condition.type !== AST_NODE_TYPES.MemberExpression ||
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
      consequent: TSESTree.Node,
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
        if (node.id.type !== AST_NODE_TYPES.Identifier || node.init == null) {
          return;
        }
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
