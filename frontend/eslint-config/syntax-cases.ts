import type { Linter } from "eslint";

export const RULE_IDS = {
  RestrictedSyntax: "no-restricted-syntax",
  ModuleFileName: "actalog/require-module-file-name",
  PlaywrightWebServer: "actalog/no-playwright-web-server",
  RuleContract: "actalog/require-rule-contract",
  ServerModuleState: "actalog/no-server-module-state",
  ServerTryCatch: "actalog/no-server-try-catch",
  TestObjectType: "actalog/no-test-object-type",
  TestInstanceofAssertion: "actalog/no-test-instanceof-assertion",
  E2ENetworkMock: "actalog/no-e2e-network-mock",
  FilenameCase: "unicorn/filename-case",
  PreferStringRaw: "unicorn/prefer-string-raw",
  ControlRegex: "sonarjs/no-control-regex",
  Fallthrough: "sonarjs/no-fallthrough",
  FunctionScopeStaticLiteral: "actalog/no-function-scope-static-literal",
  StartCsrfMiddleware: "actalog/require-start-csrf-middleware",
  CwdRelativeRecursiveRm: "actalog/no-cwd-relative-recursive-rm",
  FetchBodyHandling: "actalog/require-fetch-body-handling",
  StrictMswServer: "actalog/require-strict-msw-server",
  SilentTestPrerequisite: "actalog/no-silent-test-prerequisite",
  PlaywrightElapsedWait: "actalog/no-playwright-elapsed-wait",
} as const;

type ExpectedReport = Pick<Linter.LintMessage, "ruleId" | "line"> &
  Partial<Pick<Linter.LintMessage, "message">>;

export type SyntaxCase = [
  name: string,
  filePath: string,
  code: string,
  expected: readonly ExpectedReport[],
];

const EMPTY_MODULE = "export {};";
const FIXED_DATA = "export const getValues = () => [1, 2];";
const SERVER_STATE_AND_CATCH = "let value = 0;\ntry {} catch {}";

export const syntaxCases: readonly SyntaxCase[] = [
  [
    "allows factories and Error construction but rejects classes",
    "src/policy.mod.ts",
    [
      "export const createService = (run: () => boolean) => ({ run });",
      "export const createServiceError = (message: string, cause: unknown) => new Error(message, { cause });",
      "export class Service {}",
      "export const ServiceExpression = class {};",
      "export class ServiceError extends Error {}",
    ].join("\n"),
    [
      { ruleId: RULE_IDS.RestrictedSyntax, line: 3 },
      { ruleId: RULE_IDS.RestrictedSyntax, line: 4 },
      { ruleId: RULE_IDS.RestrictedSyntax, line: 5 },
    ],
  ],
  [
    "rejects lifecycle hooks but allows work names and non-functions",
    "src/policy.mod.ts",
    [
      "export function useWindowResize() {}",
      "export function useMountain() {}",
      "export const useMountedState = () => {};",
      "export const useOnceMore = 1;",
      'export const useMount = "event";',
      "export function useUnmount() {}",
      "export const useOnce = () => {};",
      "export const useInit = function () {};",
      "export const useMountUploader = () => {};",
    ].join("\n"),
    [
      { ruleId: RULE_IDS.RestrictedSyntax, line: 6 },
      { ruleId: RULE_IDS.RestrictedSyntax, line: 7 },
      { ruleId: RULE_IDS.RestrictedSyntax, line: 8 },
      { ruleId: RULE_IDS.RestrictedSyntax, line: 9 },
    ],
  ],
  [
    "allows computed dynamic imports and namespace Effect imports but rejects restricted dynamic and Effect forms in src",
    "src/policy.mod.ts",
    [
      'import { useSuspenseQuery } from "@tanstack/react-query";',
      'import * as Schema from "effect/Schema";',
      'import type * as SchemaType from "effect/Schema";',
      'export const loadLocal = () => import("./x");',
      `export const loadComputed = (name: string) => import(\`@tanstack/react-query/\${name}\`);`,
      'export const loadQuery = () => import("@tanstack/react-query"); import(`@tanstack/react-query`); import("@tanstack/react-query/build/x");',
      'export const loadZod = () => import("zod"); import("zod/v4");',
      'import("effect"); import("effect/Schema"); import(`effect/Effect`);',
      'import { Schema as NamedSchema } from "effect/Schema"; import type { Schema as NamedTypeSchema } from "effect/Schema";',
      'import DefaultSchema from "effect/Schema"; import "effect/Schema"; import DefaultAndNs, * as NsSchema from "effect/Schema";',
      'export * from "effect/Schema"; export { Schema as ReexportedSchema } from "effect/Schema"; import EqualsEffect = require("effect/Schema");',
    ].join("\n"),
    [
      { ruleId: RULE_IDS.RestrictedSyntax, line: 6 },
      { ruleId: RULE_IDS.RestrictedSyntax, line: 6 },
      { ruleId: RULE_IDS.RestrictedSyntax, line: 6 },
      { ruleId: RULE_IDS.RestrictedSyntax, line: 7 },
      { ruleId: RULE_IDS.RestrictedSyntax, line: 7 },
      { ruleId: RULE_IDS.RestrictedSyntax, line: 8 },
      { ruleId: RULE_IDS.RestrictedSyntax, line: 8 },
      { ruleId: RULE_IDS.RestrictedSyntax, line: 8 },
      { ruleId: RULE_IDS.RestrictedSyntax, line: 9 },
      { ruleId: RULE_IDS.RestrictedSyntax, line: 9 },
      { ruleId: RULE_IDS.RestrictedSyntax, line: 10 },
      { ruleId: RULE_IDS.RestrictedSyntax, line: 10 },
      { ruleId: RULE_IDS.RestrictedSyntax, line: 10 },
      { ruleId: RULE_IDS.RestrictedSyntax, line: 11 },
      { ruleId: RULE_IDS.RestrictedSyntax, line: 11 },
      { ruleId: RULE_IDS.RestrictedSyntax, line: 11 },
    ],
  ],
  [
    "allows named calls and callbacks but rejects both IIFE forms",
    "src/policy.mod.ts",
    [
      "const run = (items: number[]) => items.map((value) => value);",
      "run([]);",
      "(function () {})();",
      "(() => {})();",
    ].join("\n"),
    [
      { ruleId: RULE_IDS.RestrictedSyntax, line: 3 },
      { ruleId: RULE_IDS.RestrictedSyntax, line: 4 },
    ],
  ],
  [
    "rejects source names without mod with the module-name repair",
    "src/a-plain.ts",
    EMPTY_MODULE,
    [
      {
        ruleId: RULE_IDS.ModuleFileName,
        line: 1,
        message:
          "This source file does not use a module file name. Rename it to use .mod.ts, .mod.tsx, .mod.server.ts, .mod.test.ts, .mod.test.tsx, or .mod.server.test.ts and update its imports.",
      },
    ],
  ],
  [
    "keeps the String.raw and complementary Sonar diagnostics",
    "src/policy.mod.ts",
    [
      "export const GREETING = String.raw`hello`;",
      'const PATTERN = "\\x1f"; export const matcher = new RegExp(PATTERN, "u");',
      "switch (value) { case 1: { doWork(); /* falls through */ } case 2: break; }",
    ].join("\n"),
    [
      { ruleId: RULE_IDS.PreferStringRaw, line: 1 },
      { ruleId: RULE_IDS.ControlRegex, line: 2 },
      { ruleId: RULE_IDS.Fallthrough, line: 3 },
    ],
  ],
  [
    "rejects mutable state and a server TSX module",
    "src/state.mod.server.tsx",
    "let value = 0;",
    [
      { ruleId: RULE_IDS.ModuleFileName, line: 1 },
      { ruleId: RULE_IDS.ServerModuleState, line: 1 },
    ],
  ],
  [
    "rejects network mocks, local object types and elapsed waits in end-to-end tests",
    "e2e/policy.test.ts",
    [
      "page.route('/api', handler);",
      "interface Body {}",
      "page.waitForTimeout(500);",
    ].join("\n"),
    [
      { ruleId: RULE_IDS.E2ENetworkMock, line: 1 },
      { ruleId: RULE_IDS.TestObjectType, line: 2 },
      { ruleId: RULE_IDS.PlaywrightElapsedWait, line: 3 },
    ],
  ],
  [
    "rejects default rule exports and local object types in rule tests",
    "eslint-plugin-actalog/rules/policy.test.ts",
    "export default {};\ninterface Body {}",
    [
      { ruleId: RULE_IDS.RuleContract, line: 1 },
      { ruleId: RULE_IDS.TestObjectType, line: 2 },
    ],
  ],
  [
    "tooling permits fixed data and webServer but rejects classes and lifecycle hooks",
    "eslint-config/constants.ts",
    `class Service {}\nconst useMount = () => {};\n${FIXED_DATA}\nexport default { webServer: {} };`,
    [
      { ruleId: RULE_IDS.RestrictedSyntax, line: 1 },
      { ruleId: RULE_IDS.RestrictedSyntax, line: 2 },
    ],
  ],
  [
    "rejects webServer in the Playwright config",
    "playwright.config.ts",
    "export default { webServer: {} };",
    [{ ruleId: RULE_IDS.PlaywrightWebServer, line: 1 }],
  ],
  [
    "rejects webServer in a nested Playwright config",
    "e2e/playwright.config.ts",
    "export default { webServer: {} };",
    [{ ruleId: RULE_IDS.PlaywrightWebServer, line: 1 }],
  ],
  [
    "database server code rejects mutable state, missing mod and catch",
    "src/shared/database/store.server.ts",
    SERVER_STATE_AND_CATCH,
    [
      { ruleId: RULE_IDS.ModuleFileName, line: 1 },
      { ruleId: RULE_IDS.ServerModuleState, line: 1 },
      { ruleId: RULE_IDS.ServerTryCatch, line: 2 },
    ],
  ],
  [
    "rejects mutable state in middleware modules",
    "src/shared/middlewares/state.mod.ts",
    "let value = 0;",
    [{ ruleId: RULE_IDS.ServerModuleState, line: 1 }],
  ],
  [
    "allows mutable state in ordinary modules",
    "src/domains/state.mod.ts",
    "let value = 0;",
    [],
  ],
  [
    "rejects mutable state in API routes",
    "src/routes/api/state.ts",
    "var value = 0;",
    [{ ruleId: RULE_IDS.ServerModuleState, line: 1 }],
  ],
  [
    "database server tests keep test and filename checks but allow local state",
    "src/shared/database/store.server.test.ts",
    "let value = 0;\ninterface Body {}\nexpect(value instanceof Error);",
    [
      { ruleId: RULE_IDS.ModuleFileName, line: 1 },
      { ruleId: RULE_IDS.TestObjectType, line: 2 },
      { ruleId: RULE_IDS.TestInstanceofAssertion, line: 3 },
    ],
  ],
  [
    "keeps state and test policies in middleware tests",
    "src/shared/middlewares/state.mod.test.ts",
    "let value = 0;\ntype Body = {};\nexpect(value instanceof Error);",
    [
      { ruleId: RULE_IDS.ServerModuleState, line: 1 },
      { ruleId: RULE_IDS.TestObjectType, line: 2 },
      { ruleId: RULE_IDS.TestInstanceofAssertion, line: 3 },
    ],
  ],
  [
    "plain server suffixes reject catch and missing mod but not state",
    "src/store.server.ts",
    SERVER_STATE_AND_CATCH,
    [
      { ruleId: RULE_IDS.ModuleFileName, line: 1 },
      { ruleId: RULE_IDS.ServerTryCatch, line: 2 },
    ],
  ],
  [
    "rejects instanceof assertions in plugin tooling tests",
    "eslint-plugin-actalog/policy.test.ts",
    "expect(value instanceof Error);",
    [{ ruleId: RULE_IDS.TestInstanceofAssertion, line: 1 }],
  ],
  [
    "keeps test policies for mts files",
    "src/policy.test.mts",
    "interface Body {}",
    [
      { ruleId: RULE_IDS.ModuleFileName, line: 1 },
      { ruleId: RULE_IDS.TestObjectType, line: 1 },
    ],
  ],
  [
    "server test names allow fixed data without server state checks",
    "src/plain.mod.server.test.ts",
    `let value = 0;\n${FIXED_DATA}\ninterface Body {}`,
    [{ ruleId: RULE_IDS.TestObjectType, line: 3 }],
  ],
  [
    "TSX tests accept module names and fixed data but reject local types and classes",
    "src/policy.mod.test.tsx",
    `interface Body {}\n${FIXED_DATA}\nclass Service {}`,
    [
      { ruleId: RULE_IDS.TestObjectType, line: 1 },
      { ruleId: RULE_IDS.RestrictedSyntax, line: 3 },
    ],
  ],
  ["allows JavaScript names without mod", "src/policy.js", EMPTY_MODULE, []],
  [
    "allows route file names and mutable state outside API routes",
    "src/routes/BadFolder/BadName.tsx",
    "export let value = 0;",
    [],
  ],
  [
    "rejects the test.server suffix order",
    "src/d-test.mod.test.server.ts",
    EMPTY_MODULE,
    [{ ruleId: RULE_IDS.ModuleFileName, line: 1 }],
  ],
  [
    "rejects nested router names without mod",
    "src/nested/router.tsx",
    EMPTY_MODULE,
    [{ ruleId: RULE_IDS.ModuleFileName, line: 1 }],
  ],
  [
    "rejects test helper names without mod",
    "src/tests/utils/helper.ts",
    EMPTY_MODULE,
    [{ ruleId: RULE_IDS.ModuleFileName, line: 1 }],
  ],
  [
    "rejects CJS names without mod",
    "src/policy.cts",
    EMPTY_MODULE,
    [{ ruleId: RULE_IDS.ModuleFileName, line: 1 }],
  ],
  [
    "rejects deep PascalCase folder names",
    "src/shared/libs/BadFolder/nested/good-file.mod.ts",
    EMPTY_MODULE,
    [{ ruleId: RULE_IDS.FilenameCase, line: 1 }],
  ],
  [
    "rejects PascalCase folder names outside src",
    "eslint-config/BadFolder/good-file.ts",
    EMPTY_MODULE,
    [{ ruleId: RULE_IDS.FilenameCase, line: 1 }],
  ],
  [
    "rejects non-route PascalCase file names",
    "src/good-folder/BadName.mod.ts",
    EMPTY_MODULE,
    [{ ruleId: RULE_IDS.FilenameCase, line: 1 }],
  ],
  [
    "Start accepts its filename and rejects missing CSRF middleware",
    "src/start.ts",
    [
      'import { createStart } from "@tanstack/react-start";',
      "createStart(() => ({}));",
      FIXED_DATA,
    ].join("\n"),
    [
      { ruleId: RULE_IDS.StartCsrfMiddleware, line: 2 },
      { ruleId: RULE_IDS.FunctionScopeStaticLiteral, line: 3 },
    ],
  ],
  ["accepts the root router name", "src/router.tsx", EMPTY_MODULE, []],
  [
    "accepts the test environment setup name",
    "src/tests/setup-test-environment.ts",
    EMPTY_MODULE,
    [],
  ],
  [
    "TSX modules accept mod and reject fixed data in functions",
    "src/domains/a.mod.tsx",
    FIXED_DATA,
    [{ ruleId: RULE_IDS.FunctionScopeStaticLiteral, line: 1 }],
  ],
  [
    "ordinary server modules reject mutable state and catch",
    "src/domains/a.mod.server.ts",
    SERVER_STATE_AND_CATCH,
    [
      { ruleId: RULE_IDS.ServerModuleState, line: 1 },
      { ruleId: RULE_IDS.ServerTryCatch, line: 2 },
    ],
  ],
  [
    "database server TSX rejects state and missing mod but permits catch",
    "src/shared/database/a.server.tsx",
    SERVER_STATE_AND_CATCH,
    [
      { ruleId: RULE_IDS.ModuleFileName, line: 1 },
      { ruleId: RULE_IDS.ServerModuleState, line: 1 },
    ],
  ],
  [
    "API server routes reject mutable state and catch",
    "src/routes/api/a.server.ts",
    SERVER_STATE_AND_CATCH,
    [
      { ruleId: RULE_IDS.ServerModuleState, line: 1 },
      { ruleId: RULE_IDS.ServerTryCatch, line: 2 },
    ],
  ],
  [
    "API tests retain state and local type checks",
    "src/routes/api/a.test.ts",
    "let value = 0;\ninterface Body {}",
    [
      { ruleId: RULE_IDS.ServerModuleState, line: 1 },
      { ruleId: RULE_IDS.TestObjectType, line: 2 },
    ],
  ],
  [
    "rule source requires a defineRule export",
    "eslint-plugin-actalog/rules/a.ts",
    "export default {};",
    [{ ruleId: RULE_IDS.RuleContract, line: 1 }],
  ],
  [
    "nested rule helpers allow plain exports",
    "eslint-plugin-actalog/rules/nested/a.ts",
    "export default {};",
    [],
  ],
  [
    "server policy rejects unhandled fetch bodies",
    "src/domain.mod.server.ts",
    [
      "export async function load() {",
      '  await fetch("https://other.invalid");',
      "}",
    ].join("\n"),
    [{ ruleId: RULE_IDS.FetchBodyHandling, line: 2 }],
  ],
  [
    "tooling rejects recursive removal of a working-directory path",
    "scripts/check.ts",
    [
      'import { rm } from "node:fs/promises";',
      'rm("./cache", { recursive: true });',
    ].join("\n"),
    [{ ruleId: RULE_IDS.CwdRelativeRecursiveRm, line: 2 }],
  ],
  [
    "source tests reject loose MSW setup and silent prerequisites",
    "src/domain.mod.test.ts",
    [
      'import { setupServer } from "msw/node";',
      'import { it } from "vitest";',
      "setupServer();",
      'it("checks readiness", () => {',
      "  if (!process.env.READY) return;",
      "});",
    ].join("\n"),
    [
      { ruleId: RULE_IDS.StrictMswServer, line: 3 },
      { ruleId: RULE_IDS.SilentTestPrerequisite, line: 5 },
    ],
  ],
];
