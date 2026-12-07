import neverthrow, {
  rules as neverthrowRules,
} from "@ninoseki/eslint-plugin-neverthrow";
import type { TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";
import { defineConfig } from "eslint/config";
import globals from "globals";

import { matchTypeMemberFromModule } from "../eslint-plugin-actalog/type-queries.ts";
import {
  isTransparentExpression,
  unwrapExpression,
} from "../eslint-plugin-actalog/utilities.ts";
import { PLUGIN_NAMES, SEVERITY_LEVELS, testFiles } from "./constants.ts";

const RESULT_TYPE = {
  moduleName: "neverthrow",
  exportNames: ["Ok", "Err", "ResultAsync"],
  memberName: "match",
};

type ReportedNodes = WeakSet<TSESTree.Node | TSESTree.Token>;

const isAwaitOrVoid = (
  node: TSESTree.Node,
): node is
  | TSESTree.AwaitExpression
  | (TSESTree.UnaryExpression & { operator: "void" }) =>
  node.type === AST_NODE_TYPES.AwaitExpression ||
  (node.type === AST_NODE_TYPES.UnaryExpression && node.operator === "void");

const getUnreportedWrappedCall = (
  node: TSESTree.Expression,
  reported: ReportedNodes,
): TSESTree.CallExpression | undefined => {
  let expression: TSESTree.Node = node;
  let hasTypeScriptWrapper = false;
  while (!reported.has(expression)) {
    if (isAwaitOrVoid(expression)) {
      ({ argument: expression } = expression);
      continue;
    }
    if (!isTransparentExpression(expression)) break;
    hasTypeScriptWrapper ||= expression.type !== AST_NODE_TYPES.ChainExpression;
    ({ expression } = expression);
  }
  return hasTypeScriptWrapper &&
    expression.type === AST_NODE_TYPES.CallExpression &&
    !reported.has(expression)
    ? expression
    : undefined;
};

const hasReportedReceiver = (
  call: TSESTree.CallExpression,
  reported: ReportedNodes,
): boolean => {
  const callee = unwrapExpression(call.callee);
  if (callee.type !== AST_NODE_TYPES.MemberExpression) return false;
  const receiver = unwrapExpression(callee.object);
  return (
    reported.has(receiver) ||
    (receiver.type === AST_NODE_TYPES.CallExpression &&
      hasReportedReceiver(receiver, reported))
  );
};

const pluginMustUseResult = neverthrowRules["must-use-result"];
const mustUseResult: typeof pluginMustUseResult = {
  ...pluginMustUseResult,
  meta: {
    ...pluginMustUseResult.meta,
    messages: {
      mustUseResult:
        "This code does not handle a neverthrow result, so its failure can disappear. Assign the result and check `isErr()`. Throw or return the error at the boundary: `const result = await operation(); if (result.isErr()) { throw result.error; } return result.value;`. You can also return the result to a caller that checks it. Do not use `match()`, `_unsafeUnwrap()`, or `_unsafeUnwrapErr()` for this repair.",
    },
  },
  create(context) {
    const reported: ReportedNodes = new WeakSet();
    const pluginContext: typeof context = {
      ...context,
      report(descriptor) {
        if ("node" in descriptor) reported.add(descriptor.node);
        context.report(descriptor);
      },
    };
    // The spread does not copy ESLint's inherited context properties.
    Object.setPrototypeOf(pluginContext, context);
    const listeners = pluginMustUseResult.create(pluginContext);
    return {
      ...listeners,
      "ExpressionStatement:exit"(node: TSESTree.ExpressionStatement) {
        listeners["ExpressionStatement:exit"]?.(node);
        const call = getUnreportedWrappedCall(node.expression, reported);
        if (call == null || hasReportedReceiver(call, reported)) return;
        if (matchTypeMemberFromModule(call, context, RESULT_TYPE) === "match") {
          context.report({ node: call, messageId: "mustUseResult" });
        }
      },
    };
  },
};

export const sourceRules = defineConfig(
  {
    files: [
      "src/**/*.mod.server.{ts,tsx}",
      "src/shared/database/**/*.server.{ts,tsx}",
      "src/routes/api/**/*.{ts,tsx}",
      "src/shared/middlewares/**/*.{ts,tsx}",
    ],
    rules: {
      [`${PLUGIN_NAMES.Actalog}/no-server-module-state`]: SEVERITY_LEVELS.Error,
    },
  },
  {
    files: ["src/**/*.server.ts"],
    rules: {
      [`${PLUGIN_NAMES.Actalog}/no-server-try-catch`]: SEVERITY_LEVELS.Error,
    },
  },
  {
    files: ["src/**/*.{ts,tsx,mts,cts}"],
    ignores: [
      "src/routes/**",
      "src/router.tsx",
      "src/start.ts",
      "src/routeTree.gen.ts",
      "src/tests/setup-test-environment.ts",
      "src/**/*.mod.ts",
      "src/**/*.mod.tsx",
      "src/**/*.mod.server.ts",
      "src/**/*.mod.test.ts",
      "src/**/*.mod.test.tsx",
      "src/**/*.mod.server.test.ts",
    ],
    rules: {
      [`${PLUGIN_NAMES.Actalog}/require-module-file-name`]:
        SEVERITY_LEVELS.Error,
    },
  },
  {
    files: ["src/start.ts"],
    rules: {
      [`${PLUGIN_NAMES.Actalog}/require-start-csrf-middleware`]:
        SEVERITY_LEVELS.Error,
    },
  },
  {
    files: ["src/**/*.server.{ts,tsx}", "src/routes/api/**/*.{ts,tsx}"],
    rules: {
      [`${PLUGIN_NAMES.Actalog}/require-fetch-body-handling`]:
        SEVERITY_LEVELS.Error,
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/**/*.test.{ts,tsx}"],
    rules: {
      [`${PLUGIN_NAMES.Actalog}/no-module-scope-time`]: SEVERITY_LEVELS.Error,
    },
  },
  // Select the audited source paths with files. Exclude tests with ignores.
  {
    files: ["src/**/*.{ts,tsx,mts,cts}"],
    ignores: testFiles,
    rules: {
      [`${PLUGIN_NAMES.Actalog}/no-function-scope-static-literal`]:
        SEVERITY_LEVELS.Error,
    },
  },
  {
    files: ["**/*.{ts,tsx,mts,cts}", "scripts/**/*.{js,jsx,mjs,cjs}"],
    // @ts-expect-error TS2322: The typed plugin rule context includes legacy members that the ESLint 10 context lacks.
    plugins: {
      [PLUGIN_NAMES.Neverthrow]: {
        ...neverthrow,
        rules: { "must-use-result": mustUseResult },
      },
    },
    rules: {
      [`${PLUGIN_NAMES.Neverthrow}/must-use-result`]: SEVERITY_LEVELS.Error,
    },
  },
  {
    files: ["**/*.{ts,tsx,mts,cts}"],
    rules: {
      [`${PLUGIN_NAMES.Actalog}/no-result-unwrap`]: SEVERITY_LEVELS.Error,
    },
  },
  // Source files can mix browser and Node code. shared-node-browser omits window and process.
  // Oxlint needs explicit globs because it does not support extglobs.
  {
    files: ["src/**/*.ts", "src/**/*.tsx"],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    rules: {
      // Render purity prevents shared state changes and premature ref access.
      [`${PLUGIN_NAMES.ESLintReact}/globals`]: SEVERITY_LEVELS.Error,
      [`${PLUGIN_NAMES.ESLintReact}/immutability`]: SEVERITY_LEVELS.Error,
      [`${PLUGIN_NAMES.ESLintReact}/refs`]: SEVERITY_LEVELS.Error,
      [`${PLUGIN_NAMES.ReactHooks}/capitalized-calls`]: SEVERITY_LEVELS.Error,
      // Context names make component diagnostics useful.
      [`${PLUGIN_NAMES.ESLintReact}/no-missing-context-display-name`]:
        SEVERITY_LEVELS.Error,
    },
  },
  {
    files: ["src/**/*.server.ts"],
    rules: {
      // actalog/no-server-try-catch rejects every catch clause in these files.
      // The repairs of these two rules keep the catch clause, so they cannot pass.
      "preserve-caught-error": SEVERITY_LEVELS.Off,
      [`${PLUGIN_NAMES.Unicorn}/prefer-optional-catch-binding`]:
        SEVERITY_LEVELS.Off,
    },
  },
);
