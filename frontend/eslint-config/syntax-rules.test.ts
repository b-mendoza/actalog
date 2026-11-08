import path from "node:path";

import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

import { PLUGIN_NAMES } from "./constants.ts";

const CONFIG_LOAD_TIMEOUT_MS = 30_000;
const RULE_IDS = {
  RestrictedSyntax: "no-restricted-syntax",
  ServerTryCatch: `${PLUGIN_NAMES.Actalog}/no-server-try-catch`,
  TestInstanceofAssertion: `${PLUGIN_NAMES.Actalog}/no-test-instanceof-assertion`,
  RuleContract: `${PLUGIN_NAMES.Actalog}/require-rule-contract`,
  E2ENetworkMock: `${PLUGIN_NAMES.Actalog}/no-e2e-network-mock`,
  PlaywrightWebServer: `${PLUGIN_NAMES.Actalog}/no-playwright-web-server`,
  ServerModuleState: `${PLUGIN_NAMES.Actalog}/no-server-module-state`,
  TestObjectType: `${PLUGIN_NAMES.Actalog}/no-test-object-type`,
  ModuleFileName: `${PLUGIN_NAMES.Actalog}/require-module-file-name`,
  ModuleJSX: `${PLUGIN_NAMES.Actalog}/require-module-jsx`,
  FilenameCase: `${PLUGIN_NAMES.Unicorn}/filename-case`,
};
const SYNTAX_RULE_IDS = new Set(Object.values(RULE_IDS));

type SyntaxCase = [
  name: string,
  filePath: string,
  ruleIds: readonly string[],
  code?: string,
];

const cases: readonly SyntaxCase[] = [
  [
    "rejects mutable state and a server TSX module",
    "src/state.mod.server.tsx",
    [RULE_IDS.ModuleFileName, RULE_IDS.ServerModuleState],
    "let value = 0;",
  ],
  [
    "rejects network mocks and local object types in end-to-end tests",
    "e2e/policy.test.ts",
    [RULE_IDS.E2ENetworkMock, RULE_IDS.TestObjectType],
    "page.route('/api', handler); interface Body {}",
  ],
  [
    "rejects default rule exports and local object types in rule tests",
    "oxlint-plugin-actalog/rules/policy.test.ts",
    [RULE_IDS.RuleContract, RULE_IDS.TestObjectType],
    "export default {}; interface Body {}",
  ],
  [
    "allows factories, Error instances, behavior hooks, client state, object types, imports, and callbacks",
    "src/policy.mod.ts",
    [],
    [
      "export const createService = () => ({ run: () => true });\nexport const createServiceError = (message: string, cause: unknown) => new Error(message, { cause });",
      'export function useWindowResize() {}\nexport function useMountain() {}\nexport const useMountedState = () => {};\nexport const useOnceMore = 1;\nexport const useMount = "event";',
      'export const loadZod = () => import("zod");\nconst run = () => [1].map((value) => value);\nrun();',
      "let value = 0;",
      "interface Body {}",
    ].join("\n"),
  ],
  [
    "rejects classes, lifecycle hooks, dynamic Query imports, and IIFEs",
    "src/policy.mod.ts",
    [
      RULE_IDS.RestrictedSyntax,
      RULE_IDS.RestrictedSyntax,
      RULE_IDS.RestrictedSyntax,
      RULE_IDS.RestrictedSyntax,
      RULE_IDS.RestrictedSyntax,
      RULE_IDS.RestrictedSyntax,
      RULE_IDS.RestrictedSyntax,
      RULE_IDS.RestrictedSyntax,
      RULE_IDS.RestrictedSyntax,
      RULE_IDS.RestrictedSyntax,
    ],
    [
      "export class Service {}\nexport const ServiceExpression = class {};\nexport class ServiceError extends Error {}",
      "export function useMount() {}\nexport const useOnce = () => {};\nexport const useInit = function () {};\nexport const useMountUploader = () => {};",
      'export const loadQuery = () => import("@tanstack/react-query");',
      "(function () {})();\n(() => {})();",
    ].join("\n"),
  ],
  ["allows module names outside src", "outside.ts", []],
  ["allows server test names", "src/plain.mod.server.test.ts", []],
  ["allows the router entry file", "src/router.tsx", []],
  ["allows route file names", "src/routes/index.tsx", []],
  ["allows the start entry file", "src/start.ts", []],
  ["allows the test setup file", "src/tests/setup-test-environment.ts", []],
  [
    "rejects TSX modules without JSX",
    "src/b-empty.mod.tsx",
    [RULE_IDS.ModuleJSX],
  ],
  [
    "rejects the test.server suffix order",
    "src/d-test.mod.test.server.ts",
    [RULE_IDS.ModuleFileName],
  ],
  [
    "rejects nested router names without mod",
    "src/nested/router.tsx",
    [RULE_IDS.ModuleFileName],
  ],
  [
    "rejects other setup names without mod",
    "src/tests/other-setup.ts",
    [RULE_IDS.ModuleFileName],
  ],
  [
    "rejects test helper names without mod",
    "src/tests/utils/helper.ts",
    [RULE_IDS.ModuleFileName],
  ],
  [
    "rejects classes and lifecycle hook names in tooling",
    "eslint-config/constants.ts",
    [RULE_IDS.RestrictedSyntax, RULE_IDS.RestrictedSyntax],
    "class Service {}\nconst useMount = () => {};",
  ],
  [
    "rejects webServer in the Playwright config",
    "playwright.config.ts",
    [RULE_IDS.PlaywrightWebServer],
    "export default { webServer: {} };",
  ],
  [
    "rejects mutable state and missing mod in database server modules",
    "src/shared/database/store.server.ts",
    [RULE_IDS.ModuleFileName, RULE_IDS.ServerModuleState],
    "let value = 0;",
  ],
  [
    "rejects mutable state in middleware modules",
    "src/shared/middlewares/state.mod.ts",
    [RULE_IDS.ServerModuleState],
    "let value = 0;",
  ],
  [
    "rejects mutable state in API routes",
    "src/routes/api/state.ts",
    [RULE_IDS.ServerModuleState],
    "var value = 0;",
  ],
  [
    "keeps filename and test policies in server tests",
    "src/shared/database/store.server.test.ts",
    [
      RULE_IDS.ModuleFileName,
      RULE_IDS.TestObjectType,
      RULE_IDS.TestInstanceofAssertion,
    ],
    "interface Body {}\nexpect(value instanceof Error);",
  ],
  [
    "keeps state and test policies in middleware tests",
    "src/shared/middlewares/state.mod.test.ts",
    [
      RULE_IDS.ServerModuleState,
      RULE_IDS.TestObjectType,
      RULE_IDS.TestInstanceofAssertion,
    ],
    "let value = 0;\ntype Body = {};\nexpect(value instanceof Error);",
  ],
  [
    "rejects missing mod in ordinary server names",
    "src/store.server.ts",
    [RULE_IDS.ModuleFileName],
    "let value = 0;",
  ],
  [
    "allows switch statements",
    "src/policy.mod.ts",
    [],
    'export function label(value: "ready" | "done") { switch (value) { case "ready": return "Ready"; case "done": return "Done"; } }',
  ],
  [
    "allows cleanup without a catch in server modules",
    "src/policy.mod.server.ts",
    [],
    "try { run(); } finally { cleanup(); }",
  ],
  [
    "rejects catch clauses in server modules",
    "src/policy.mod.server.ts",
    [RULE_IDS.ServerTryCatch],
    "try {} catch {}",
  ],
  [
    "rejects local object types in tooling tests",
    "eslint-config/policy.test.ts",
    [RULE_IDS.TestObjectType],
    "interface Body {}",
  ],
  [
    "keeps test policies for mts files",
    "src/policy.test.mts",
    [RULE_IDS.ModuleFileName, RULE_IDS.TestObjectType],
    "interface Body {}",
  ],
  ["allows TSX tests without JSX", "src/policy.mod.test.tsx", []],
  [
    "rejects declaration names without mod",
    "src/policy.d.ts",
    [RULE_IDS.ModuleFileName],
  ],
  [
    "rejects CJS names without mod",
    "src/policy.cts",
    [RULE_IDS.ModuleFileName],
  ],
  [
    "rejects ESM names without mod",
    "src/policy.mts",
    [RULE_IDS.ModuleFileName],
  ],
  ["allows JavaScript names without mod", "src/policy.js", []],
  ["allows route test names without mod", "src/routes/-policy.test.tsx", []],
  [
    "allows kebab-case folder and file names",
    "src/good-folder/good-file.mod.ts",
    [],
  ],
  [
    "rejects deep PascalCase folder names",
    "src/shared/libs/BadFolder/nested/good-file.mod.ts",
    [RULE_IDS.FilenameCase],
  ],
  [
    "rejects PascalCase folder names outside src",
    "eslint-config/BadFolder/good-file.ts",
    [RULE_IDS.FilenameCase],
  ],
  ["allows route folder names", "src/routes/BadFolder/index.tsx", []],
];

describe("effective syntax and filename policies after the Oxlint bridge", () => {
  const linter = new ESLint({
    cwd: path.join(import.meta.dirname, ".."),
    overrideConfigFile: path.join(
      import.meta.dirname,
      "..",
      "eslint.config.ts",
    ),
    overrideConfig: {
      languageOptions: { parserOptions: { projectService: false } },
    },
    ruleFilter: ({ ruleId }) => SYNTAX_RULE_IDS.has(ruleId),
  });

  beforeAll(async () => {
    await linter.calculateConfigForFile("eslint.config.ts");
  }, CONFIG_LOAD_TIMEOUT_MS);

  it.each([
    ".output/server/index.mjs",
    ".vercel/output/index.mjs",
    "coverage/index.ts",
    "oxlint-plugin-actalog/fixtures/negative/no-server-try-catch.ts",
    "src/routeTree.gen.ts",
  ])("ignores %s through ESLint global ignores", async (filePath) => {
    expect(await linter.isPathIgnored(filePath)).toBe(true);
  });

  it("rejects source names without mod with the module-name repair", async () => {
    const [result] = await linter.lintText("export {};", {
      filePath: "src/a-plain.ts",
    });

    expect.assert(result != null);
    expect(
      result.messages.map(({ ruleId, message }) => ({ ruleId, message })),
    ).toEqual([
      {
        ruleId: RULE_IDS.ModuleFileName,
        message:
          "This source file does not use a module file name. Rename it to use .mod.ts, .mod.tsx, .mod.server.ts, .mod.test.ts, .mod.test.tsx, or .mod.server.test.ts and update its imports.",
      },
    ]);
  });

  it.each<SyntaxCase>(cases)(
    "%s in %s",
    async (...[_name, filePath, ruleIds, code = "export {};"]: SyntaxCase) => {
      const [result] = await linter.lintText(code, { filePath });

      expect.assert(result != null);
      expect(result.messages.map(({ ruleId }) => ruleId)).toEqual(ruleIds);
    },
  );
});
