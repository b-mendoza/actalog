import type { TSESTree } from "@typescript-eslint/utils";

import { defineRule } from "./define-rule.ts";
import noCwdRelativeRecursiveRm from "./rules/no-cwd-relative-recursive-rm.ts";
import noE2ENetworkMock from "./rules/no-e2e-network-mock.ts";
import noFunctionScopeStaticLiteral from "./rules/no-function-scope-static-literal.ts";
import noLateRequestBodyRead from "./rules/no-late-request-body-read.ts";
import noModuleScopeHttpClient from "./rules/no-module-scope-http-client.ts";
import noModuleScopeTime from "./rules/no-module-scope-time.ts";
import noPlaywrightElapsedWait from "./rules/no-playwright-elapsed-wait.ts";
import noQueryClientProps from "./rules/no-query-client-props.ts";
import noResultUnwrap from "./rules/no-result-unwrap.ts";
import noSilentTestPrerequisite from "./rules/no-silent-test-prerequisite.ts";
import noTestInstanceofAssertion from "./rules/no-test-instanceof-assertion.ts";
import prefetchRouteDataWithoutWaiting from "./rules/prefetch-route-data-without-waiting.ts";
import requireBackendRequestSignal from "./rules/require-backend-request-signal.ts";
import requireColocatedTest from "./rules/require-colocated-test.ts";
import requireFetchBodyHandling from "./rules/require-fetch-body-handling.ts";
import requireKyJsonSchema from "./rules/require-ky-json-schema.ts";
import requireRelativeBackendPath from "./rules/require-relative-backend-path.ts";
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
            "Concurrent server requests share this module-scope let or var state. Move request-local mutation into request scope. Put request dependencies in `appBindingsMiddleware` and read them with `getAppBindings()`. Use `const` only when no request changes the value or its contents. Do not move the mutation into a module-scope object or array.",
        },
      ],
    ),
    "no-server-try-catch": defineSelectorRule(
      "Disallow catch clauses in server files.",
      [
        {
          selector: 'TryStatement[handler.type="CatchClause"]',
          message:
            "A server catch clause can treat programming errors as dependency failures. Await ResultAsync.fromPromise for the dependency call, check result.isErr(), then throw result.error at the tRPC boundary. Use try/finally without catch for cleanup.",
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
            "This declaration defines a test-local object type. Export a schema-derived type beside its schema, such as `export type X = z.output<typeof xSchema>`, and import it into this test. Do not keep a parallel test-only object type.",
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

    "no-e2e-network-mock": noE2ENetworkMock,
    "no-function-scope-static-literal": noFunctionScopeStaticLiteral,
    "no-late-request-body-read": noLateRequestBodyRead,
    "no-module-scope-http-client": noModuleScopeHttpClient,
    "no-query-client-props": noQueryClientProps,
    "no-result-unwrap": noResultUnwrap,
    "no-silent-test-prerequisite": noSilentTestPrerequisite,
    "no-test-instanceof-assertion": noTestInstanceofAssertion,
    "prefetch-route-data-without-waiting": prefetchRouteDataWithoutWaiting,
    "require-backend-request-signal": requireBackendRequestSignal,
    "require-colocated-test": requireColocatedTest,
    "require-ky-json-schema": requireKyJsonSchema,
    "require-relative-backend-path": requireRelativeBackendPath,
    "require-strict-msw-server": requireStrictMswServer,
    "use-effect-in-custom-hook": useEffectInCustomHook,
    "use-shared-render-helper": useSharedRenderHelper,
  },
};
