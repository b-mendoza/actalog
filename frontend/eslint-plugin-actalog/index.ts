import noCwdRelativeRecursiveRm from "./rules/no-cwd-relative-recursive-rm.ts";
import noDiscardedResult from "./rules/no-discarded-result.ts";
import noE2ENetworkMock from "./rules/no-e2e-network-mock.ts";
import noFunctionScopeStaticLiteral from "./rules/no-function-scope-static-literal.ts";
import noLateRequestBodyRead from "./rules/no-late-request-body-read.ts";
import noModuleScopeHttpClient from "./rules/no-module-scope-http-client.ts";
import noModuleScopeTime from "./rules/no-module-scope-time.ts";
import noPlaywrightElapsedWait from "./rules/no-playwright-elapsed-wait.ts";
import noPlaywrightWebServer from "./rules/no-playwright-web-server.ts";
import noQueryClientProps from "./rules/no-query-client-props.ts";
import noServerModuleState from "./rules/no-server-module-state.ts";
import noServerTryCatch from "./rules/no-server-try-catch.ts";
import noSilentTestPrerequisite from "./rules/no-silent-test-prerequisite.ts";
import noTestInstanceofAssertion from "./rules/no-test-instanceof-assertion.ts";
import noTestObjectType from "./rules/no-test-object-type.ts";
import noTestTypeAssertionImport from "./rules/no-test-type-assertion-import.ts";
import prefetchRouteDataWithoutWaiting from "./rules/prefetch-route-data-without-waiting.ts";
import requireBackendRequestSignal from "./rules/require-backend-request-signal.ts";
import requireColocatedTest from "./rules/require-colocated-test.ts";
import requireFetchBodyHandling from "./rules/require-fetch-body-handling.ts";
import requireKyJsonSchema from "./rules/require-ky-json-schema.ts";
import requireModuleFileName from "./rules/require-module-file-name.ts";
import requireModuleJsx from "./rules/require-module-jsx.ts";
import requireRelativeBackendPath from "./rules/require-relative-backend-path.ts";
import requireRuleContract from "./rules/require-rule-contract.ts";
import requireStartCsrfMiddleware from "./rules/require-start-csrf-middleware.ts";
import requireStrictMswServer from "./rules/require-strict-msw-server.ts";
import useEffectInCustomHook from "./rules/use-effect-in-custom-hook.ts";
import useSharedRenderHelper from "./rules/use-shared-render-helper.ts";

export default {
  meta: { name: "eslint-plugin-actalog" },
  rules: {
    "require-start-csrf-middleware": requireStartCsrfMiddleware,
    "no-module-scope-time": noModuleScopeTime,
    "no-playwright-elapsed-wait": noPlaywrightElapsedWait,
    "no-cwd-relative-recursive-rm": noCwdRelativeRecursiveRm,
    "require-fetch-body-handling": requireFetchBodyHandling,

    "no-discarded-result": noDiscardedResult,
    "no-e2e-network-mock": noE2ENetworkMock,
    "no-function-scope-static-literal": noFunctionScopeStaticLiteral,
    "no-late-request-body-read": noLateRequestBodyRead,
    "no-module-scope-http-client": noModuleScopeHttpClient,
    "no-playwright-web-server": noPlaywrightWebServer,
    "no-query-client-props": noQueryClientProps,
    "no-server-module-state": noServerModuleState,
    "no-server-try-catch": noServerTryCatch,
    "no-silent-test-prerequisite": noSilentTestPrerequisite,
    "no-test-instanceof-assertion": noTestInstanceofAssertion,
    "no-test-object-type": noTestObjectType,
    "no-test-type-assertion-import": noTestTypeAssertionImport,
    "prefetch-route-data-without-waiting": prefetchRouteDataWithoutWaiting,
    "require-backend-request-signal": requireBackendRequestSignal,
    "require-colocated-test": requireColocatedTest,
    "require-ky-json-schema": requireKyJsonSchema,
    "require-module-file-name": requireModuleFileName,
    "require-module-jsx": requireModuleJsx,
    "require-relative-backend-path": requireRelativeBackendPath,
    "require-rule-contract": requireRuleContract,
    "require-strict-msw-server": requireStrictMswServer,
    "use-effect-in-custom-hook": useEffectInCustomHook,
    "use-shared-render-helper": useSharedRenderHelper,
  },
};
