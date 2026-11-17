import type { TSESLint, TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import {
  getConstDeclaratorInitializer,
  getImportName,
  getRawPropertyName,
  getReferencedVariable,
  getStaticPropertyName,
  isFunction,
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
  const variable = getReferencedVariable(reference, sourceCode);
  const definition = variable?.defs.find(
    (candidate) => getImportName(candidate, source) != null,
  );
  if (definition == null) return null;
  const imported = getImportName(definition, source);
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

const isCallArgument = (
  call: TSESTree.CallExpression,
  node: TSESTree.Node,
): boolean => {
  const callArguments: readonly TSESTree.Node[] = call.arguments;
  return callArguments.includes(node);
};

const getEnclosingHook = (
  node: TSESTree.Node,
  sourceCode: TSESLint.SourceCode,
): string | null => {
  let { parent } = node;
  while (parent != null) {
    if (isFunction(parent)) {
      const call = parent.parent;
      return call.type === AST_NODE_TYPES.CallExpression &&
        isCallArgument(call, parent)
        ? getImportedApi(call.callee, "vitest", sourceCode)
        : null;
    }
    ({ parent } = parent);
  }
  return null;
};

const getLifecycleCalls = (
  calls: TSESTree.CallExpression[],
  server: TSESLint.Scope.Variable,
  sourceCode: TSESLint.SourceCode,
) => {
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
  const listens: TSESTree.CallExpression[] = [];
  let hasReset = false;
  let hasClose = false;
  const serverCalls = calls.filter(
    (call) =>
      call.callee.type === AST_NODE_TYPES.MemberExpression &&
      isServerReference(call.callee.object),
  );
  for (const call of serverCalls) {
    const method = getStaticPropertyName(call.callee);
    if (method === "listen") listens.push(call);
    else if (method === "resetHandlers") {
      hasReset ||= getEnclosingHook(call, sourceCode) === "afterEach";
    } else if (method === "close") {
      hasClose ||= getEnclosingHook(call, sourceCode) === "afterAll";
    }
  }
  return { listens, hasReset, hasClose };
};

const GUIDANCE =
  'Call `{{ serverName }}.listen({ onUnhandledFrame: "error" })`, `{{ serverName }}.resetHandlers()` inside an `afterEach` callback, and `{{ serverName }}.close()` inside an `afterAll` callback. Import the hooks from `vitest`.';

export default defineRule({
  meta: {
    type: "problem",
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
          const { listens, hasReset, hasClose } = getLifecycleCalls(
            calls,
            server,
            context.sourceCode,
          );
          const unsafeListens = listens.filter((call) => !isStrictListen(call));
          if (
            !hasReset ||
            !hasClose ||
            unsafeListens.length === listens.length
          ) {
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
