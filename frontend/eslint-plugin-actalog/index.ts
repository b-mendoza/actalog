import type { TSESTree } from "@typescript-eslint/utils";

import { defineRule } from "./define-rule.ts";
import noCwdRelativeRecursiveRm from "./rules/no-cwd-relative-recursive-rm.ts";
import noDiscardedEffectProgram from "./rules/no-discarded-effect-program.ts";
import noE2ENetworkMock from "./rules/no-e2e-network-mock.ts";
import noEffectRuntimeEscape from "./rules/no-effect-runtime-escape.ts";
import noFunctionScopeStaticLiteral from "./rules/no-function-scope-static-literal.ts";
import noLateRequestBodyRead from "./rules/no-late-request-body-read.ts";
import noModuleScopeTime from "./rules/no-module-scope-time.ts";
import noPlaywrightElapsedWait from "./rules/no-playwright-elapsed-wait.ts";
import noQueryClientProps from "./rules/no-query-client-props.ts";
import noSilentTestPrerequisite from "./rules/no-silent-test-prerequisite.ts";
import noSwallowedEffectFailure from "./rules/no-swallowed-effect-failure.ts";
import noTestInstanceofAssertion from "./rules/no-test-instanceof-assertion.ts";
import prefetchRouteDataWithoutWaiting from "./rules/prefetch-route-data-without-waiting.ts";
import requireColocatedTest from "./rules/require-colocated-test.ts";
import requireFetchBodyHandling from "./rules/require-fetch-body-handling.ts";
import requireStartCsrfMiddleware from "./rules/require-start-csrf-middleware.ts";
import requireStrictMswServer from "./rules/require-strict-msw-server.ts";
import useEffectInCustomHook from "./rules/use-effect-in-custom-hook.ts";
import useSharedRenderHelper from "./rules/use-shared-render-helper.ts";

interface SyntaxRestriction {
  selector: string;
  message: string;
}

const defineSelectorRule = (
  description: string,
  restrictions: readonly SyntaxRestriction[],
) => {
  const entries = restrictions.map(({ selector, message }, index) => ({
    selector,
    message,
    messageId: `restriction${index}`,
  }));

  return defineRule({
    meta: {
      docs: { description },
      messages: Object.fromEntries(
        entries.map(({ messageId, message }) => [messageId, message] as const),
      ),
    },
    create(context) {
      return Object.fromEntries(
        entries.map(
          ({ selector, messageId }) =>
            [
              selector,
              (node: TSESTree.Node) => {
                context.report({ node, messageId });
              },
            ] as const,
        ),
      );
    },
  });
};

export default {
  meta: { name: "eslint-plugin-actalog" },
  rules: {
    "no-playwright-web-server": defineSelectorRule(
      "Require Playwright to use services that are already running.",
      [
        {
          selector:
            "Property:matches([key.name='webServer'], [key.value='webServer'])",
          message:
            "A webServer property makes Playwright start services. Remove webServer from defineConfig and start the frontend and backend before running the suite.",
        },
      ],
    ),
    "no-server-module-state": defineSelectorRule(
      "Disallow mutable variable declarations at server module scope.",
      [
        {
          selector:
            "Program > VariableDeclaration[kind=/^(let|var)$/], Program > ExportNamedDeclaration > VariableDeclaration[kind=/^(let|var)$/]",
          message:
            "Concurrent requests share this module-level mutable state. Build request dependencies in appBindingsMiddleware and read services with yield* inside Effect.gen. Keep mutation inside the request; a module-level const object does not isolate its contents.",
        },
      ],
    ),
    "no-server-try-catch": defineSelectorRule(
      "Disallow catch clauses in server files.",
      [
        {
          selector: 'TryStatement[handler.type="CatchClause"]',
          message:
            "A server catch clause can turn a programming defect into a dependency failure. Map only the dependency Effect with Effect.mapError, recover explicitly with Effect.catchTag, and translate the typed failure in runtime.run. Use try/finally for cleanup.",
        },
      ],
    ),
    "no-test-object-type": defineSelectorRule(
      "Disallow test-local object type declarations.",
      [
        {
          selector:
            "TSTypeAliasDeclaration[typeAnnotation.type='TSTypeLiteral'], TSInterfaceDeclaration",
          message:
            "A test-local object type can drift from production. Export the schema-derived type beside its schema, such as typeof schema.Type, and import it into this test.",
        },
      ],
    ),
    "require-module-file-name": defineSelectorRule(
      "Require module file names for source files.",
      [
        {
          selector: "Program",
          message:
            "This source file does not use a module file name. Rename it to use .mod.ts, .mod.tsx, .mod.server.ts, .mod.test.ts, .mod.test.tsx, or .mod.server.test.ts and update its imports.",
        },
      ],
    ),
    "require-rule-contract": defineSelectorRule(
      "Require defineRule exports and shared report messages.",
      [
        {
          selector:
            "CallExpression[callee.object.name='context']:matches([callee.property.name='report'], [callee.property.value='report']) > ObjectExpression > Property:matches([key.name='message'], [key.value='message'])",
          message:
            "context.report uses inline message text instead of a shared template. Add the template to meta.messages, then report with messageId and data so diagnostics stay consistent.",
        },
        {
          selector:
            "ExportDefaultDeclaration:not([declaration.type='CallExpression'][declaration.callee.name='defineRule'])",
          message:
            "This default export does not show the defineRule call that checks the rule contract. Use export default defineRule({ meta, create }) so the export states that contract.",
        },
      ],
    ),
    "require-start-csrf-middleware": requireStartCsrfMiddleware,
    "no-module-scope-time": noModuleScopeTime,
    "no-playwright-elapsed-wait": noPlaywrightElapsedWait,
    "no-cwd-relative-recursive-rm": noCwdRelativeRecursiveRm,
    "require-fetch-body-handling": requireFetchBodyHandling,

    "no-discarded-effect-program": noDiscardedEffectProgram,
    "no-e2e-network-mock": noE2ENetworkMock,
    "no-effect-runtime-escape": noEffectRuntimeEscape,
    "no-function-scope-static-literal": noFunctionScopeStaticLiteral,
    "no-late-request-body-read": noLateRequestBodyRead,
    "no-query-client-props": noQueryClientProps,
    "no-silent-test-prerequisite": noSilentTestPrerequisite,
    "no-swallowed-effect-failure": noSwallowedEffectFailure,
    "no-test-instanceof-assertion": noTestInstanceofAssertion,
    "prefetch-route-data-without-waiting": prefetchRouteDataWithoutWaiting,
    "require-colocated-test": requireColocatedTest,
    "require-strict-msw-server": requireStrictMswServer,
    "use-effect-in-custom-hook": useEffectInCustomHook,
    "use-shared-render-helper": useSharedRenderHelper,
  },
};
