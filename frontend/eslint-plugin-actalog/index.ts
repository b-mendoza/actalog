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
import {
  defineSelectorRule,
  selectorRuleDefinitions,
} from "./selector-rules.ts";

export default {
  meta: { name: "eslint-plugin-actalog" },
  rules: {
    ...Object.fromEntries(
      Object.entries(selectorRuleDefinitions).map(
        ([ruleId, [description, restrictions]]) =>
          [ruleId, defineSelectorRule(description, restrictions)] as const,
      ),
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
