import type { TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import type { RuleContext } from "../module-symbols.ts";
import { doesReferToModuleExport } from "../module-symbols.ts";

const EFFECT_MODULE = "effect/Effect";

const PROHIBITED_RUNTIME_EXPORTS = [
  { moduleName: EFFECT_MODULE, exportName: "runPromise" },
  { moduleName: EFFECT_MODULE, exportName: "runPromiseExit" },
  { moduleName: EFFECT_MODULE, exportName: "runSync" },
  { moduleName: EFFECT_MODULE, exportName: "runSyncExit" },
  { moduleName: EFFECT_MODULE, exportName: "runFork" },
  { moduleName: EFFECT_MODULE, exportName: "runCallback" },
  { moduleName: EFFECT_MODULE, exportName: "forkDetach" },
  { moduleName: EFFECT_MODULE, exportName: "runForkWith" },
  { moduleName: EFFECT_MODULE, exportName: "runCallbackWith" },
  { moduleName: EFFECT_MODULE, exportName: "runPromiseWith" },
  { moduleName: EFFECT_MODULE, exportName: "runPromiseExitWith" },
  { moduleName: EFFECT_MODULE, exportName: "runSyncWith" },
  { moduleName: EFFECT_MODULE, exportName: "runSyncExitWith" },
] as const;

const doesMatchRuntimeExport = (
  node: TSESTree.Node,
  context: RuleContext,
): boolean =>
  PROHIBITED_RUNTIME_EXPORTS.some((moduleExport) =>
    doesReferToModuleExport(node, context, moduleExport),
  );

export default defineRule({
  meta: {
    docs: {
      description:
        "Disallow direct Effect runtime execution outside the shared request executor.",
    },
    messages: {
      runtimeEscape:
        "`{{source}}` bypasses request cancellation, correlation and safe diagnostics. Return the program or yield* it inside Effect.gen; at a server boundary use runtime.run(operation, program).",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        if (doesMatchRuntimeExport(node.callee, context)) {
          context.report({
            node,
            messageId: "runtimeEscape",
            data: { source: context.sourceCode.getText(node.callee) },
          });
        }
        for (const argument of node.arguments) {
          if (
            argument.type !== AST_NODE_TYPES.SpreadElement &&
            doesMatchRuntimeExport(argument, context)
          ) {
            context.report({
              node: argument,
              messageId: "runtimeEscape",
              data: { source: context.sourceCode.getText(argument) },
            });
          }
        }
      },
    };
  },
});
