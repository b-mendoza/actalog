import type { TSESLint, TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import {
  directImportName,
  functionOwner,
  getConstDeclaratorInitializer,
  getRawPropertyName,
  getReferencedVariable,
  getStaticPropertyName,
  isTestFile,
} from "../utilities.ts";

const getImportedApi = (
  node: TSESTree.Node,
  source: string,
  sourceCode: TSESLint.SourceCode,
): string | null => {
  const reference =
    node.type === AST_NODE_TYPES.MemberExpression ? node.object : node;
  if (reference.type !== AST_NODE_TYPES.Identifier) return null;
  const imported = directImportName(reference, source, sourceCode);
  if (imported === "*") return getStaticPropertyName(node);
  return node.type === AST_NODE_TYPES.Identifier ? imported : null;
};

const isStrictListen = (node: TSESTree.CallExpression): boolean => {
  const [options] = node.arguments;
  if (options?.type !== AST_NODE_TYPES.ObjectExpression) return false;
  // A later spread or dynamic key can override the strict option.
  const lastOption = options.properties.findLast((property) => {
    if (property.type === AST_NODE_TYPES.SpreadElement) return true;
    const key = getRawPropertyName(property.key, property.computed);
    return key == null || key === "onUnhandledFrame";
  });
  return (
    lastOption?.type === AST_NODE_TYPES.Property &&
    getRawPropertyName(lastOption.key, lastOption.computed) ===
      "onUnhandledFrame" &&
    lastOption.value.type === AST_NODE_TYPES.Literal &&
    lastOption.value.value === "error"
  );
};

const getEnclosingHook = (
  node: TSESTree.CallExpression,
  sourceCode: TSESLint.SourceCode,
): string | null => {
  const owner = functionOwner(node);
  if (
    owner.type !== AST_NODE_TYPES.ArrowFunctionExpression &&
    owner.type !== AST_NODE_TYPES.FunctionExpression
  ) {
    return null;
  }
  const call = owner.parent;
  return call.type === AST_NODE_TYPES.CallExpression &&
    call.arguments.some((argument) => argument === owner)
    ? getImportedApi(call.callee, "vitest", sourceCode)
    : null;
};

const getLifecycleCalls = (
  calls: TSESTree.CallExpression[],
  server: TSESLint.Scope.Variable,
  sourceCode: TSESLint.SourceCode,
): {
  unsafeListens: TSESTree.CallExpression[];
  hasStrictListen: boolean;
  hasReset: boolean;
  hasClose: boolean;
} => {
  const isServerReference = (
    node: TSESTree.Node,
    seen = new Set<TSESLint.Scope.Variable>(),
  ): boolean => {
    if (node.type !== AST_NODE_TYPES.Identifier) return false;
    const variable = getReferencedVariable(node, sourceCode);
    if (variable === server) return true;
    if (variable == null || seen.has(variable)) return false;
    seen.add(variable);
    return variable.defs.some((definition) => {
      const initializer = getConstDeclaratorInitializer(definition);
      return initializer != null && isServerReference(initializer, seen);
    });
  };
  const unsafeListens: TSESTree.CallExpression[] = [];
  let hasStrictListen = false;
  let hasReset = false;
  let hasClose = false;
  const recordLifecycleCall = (
    call: TSESTree.CallExpression,
    method: string | null,
  ): void => {
    if (method === "listen") {
      if (isStrictListen(call)) hasStrictListen = true;
      else unsafeListens.push(call);
    } else if (method === "resetHandlers") {
      hasReset ||= getEnclosingHook(call, sourceCode) === "afterEach";
    } else if (method === "close") {
      hasClose ||= getEnclosingHook(call, sourceCode) === "afterAll";
    }
  };
  for (const call of calls) {
    const { callee } = call;
    if (
      callee.type === AST_NODE_TYPES.MemberExpression &&
      isServerReference(callee.object)
    ) {
      recordLifecycleCall(call, getStaticPropertyName(callee));
    }
  }
  return { unsafeListens, hasStrictListen, hasReset, hasClose };
};

const GUIDANCE =
  'Call `{{ serverName }}.listen({ onUnhandledFrame: "error" })`, `{{ serverName }}.resetHandlers()` inside an `afterEach` callback, and `{{ serverName }}.close()` inside an `afterAll` callback. Import the hooks from `vitest`.';

export default defineRule({
  meta: {
    docs: {
      description:
        "Require strict MSW interception and test lifecycle cleanup.",
    },
    messages: {
      unboundServer: `\`{{ setupCall }}\` creates an unnamed MSW server. Assign it with \`const server = {{ setupCall }};\`. ${
        GUIDANCE
      }`,
      missingLifecycle: `\`{{ serverName }}\` is missing strict MSW lifecycle calls. ${GUIDANCE}`,
      unsafeListen: `\`{{ serverName }}.listen\` does not set \`onUnhandledFrame\` to \`"error"\`. ${
        GUIDANCE
      }`,
    },
  },
  create(context) {
    if (!isTestFile(context.filename)) return {};
    const servers = new Map<TSESLint.Scope.Variable, TSESTree.Identifier>();
    const calls: TSESTree.CallExpression[] = [];
    return {
      CallExpression(node) {
        if (
          getImportedApi(node.callee, "msw/node", context.sourceCode) ===
          "setupServer"
        ) {
          const declaration = node.parent;
          if (
            declaration.type !== AST_NODE_TYPES.VariableDeclarator ||
            declaration.id.type !== AST_NODE_TYPES.Identifier
          ) {
            context.report({
              node,
              messageId: "unboundServer",
              data: {
                serverName: "server",
                setupCall: context.sourceCode.getText(node),
              },
            });
            return;
          }
          const [variable] =
            context.sourceCode.getDeclaredVariables(declaration);
          if (variable != null) servers.set(variable, declaration.id);
        }
        calls.push(node);
      },
      "Program:exit"() {
        for (const [server, binding] of servers) {
          const { unsafeListens, hasStrictListen, hasReset, hasClose } =
            getLifecycleCalls(calls, server, context.sourceCode);
          if (!hasStrictListen || !hasReset || !hasClose) {
            context.report({
              node: binding,
              messageId: "missingLifecycle",
              data: { serverName: binding.name },
            });
          }
          for (const call of unsafeListens) {
            context.report({
              node: call,
              messageId: "unsafeListen",
              data: { serverName: binding.name },
            });
          }
        }
      },
    };
  },
});
