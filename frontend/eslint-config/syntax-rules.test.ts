import path from "node:path";

import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";
import * as z from "zod";

import { PLUGIN_NAMES, SEVERITY_LEVELS } from "./constants.ts";

const PLACEMENT_RULE = `${PLUGIN_NAMES.Actalog}/no-function-scope-static-literal`;
const placementSettingSchema = z.tuple([z.number()]).optional();
const placementConfigSchema = z.object({
  rules: z.object({ [PLACEMENT_RULE]: placementSettingSchema }),
});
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
  PreferStringRaw: `${PLUGIN_NAMES.Unicorn}/prefer-string-raw`,
  ControlRegex: `${PLUGIN_NAMES.SonarJS}/no-control-regex`,
  Fallthrough: `${PLUGIN_NAMES.SonarJS}/no-fallthrough`,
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
    "rejects a String.raw tag on plain text",
    "src/policy.mod.ts",
    [RULE_IDS.PreferStringRaw],
    "export const GREETING = String.raw`hello`;",
  ],
  [
    "rejects a control character in a constant regex pattern",
    "src/policy.mod.ts",
    [RULE_IDS.ControlRegex],
    'const PATTERN = "\\x1f"; export const matcher = new RegExp(PATTERN, "u");',
  ],
  [
    "rejects fallthrough marked only inside a case block",
    "src/policy.mod.ts",
    [RULE_IDS.Fallthrough],
    "switch (value) { case 1: { doWork(); /* falls through */ } case 2: break; }",
  ],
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
    "eslint-plugin-actalog/rules/policy.test.ts",
    [RULE_IDS.RuleContract, RULE_IDS.TestObjectType],
    "export default {}; interface Body {}",
  ],
  ["allows server test names", "src/plain.mod.server.test.ts", []],
  ["allows the router entry file", "src/router.tsx", []],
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
    "rejects webServer in a nested Playwright config",
    "e2e/playwright.config.ts",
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
    "rejects instanceof assertions in plugin tooling tests",
    "eslint-plugin-actalog/policy.test.ts",
    [RULE_IDS.TestInstanceofAssertion],
    "expect(value instanceof Error);",
  ],
  [
    "keeps test policies for mts files",
    "src/policy.test.mts",
    [RULE_IDS.ModuleFileName, RULE_IDS.TestObjectType],
    "interface Body {}",
  ],
  ["allows TSX tests without JSX", "src/policy.mod.test.tsx", []],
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
  ["allows route file names", "src/routes/BadFolder/BadName.tsx", []],
  [
    "rejects non-route PascalCase file names",
    "src/good-folder/BadName.mod.ts",
    [RULE_IDS.FilenameCase],
  ],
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

  it("enables fixed data placement only in non-test source files", async () => {
    const paths = [
      ["src/start.ts", SEVERITY_LEVELS.Error],
      ["src/start.mod.server.test.ts", 0],
      ["src/domains/landing/landing-page.mod.tsx", SEVERITY_LEVELS.Error],
      ["src/domains/landing/landing-page.mod.test.tsx", 0],
      ["scripts/hard-clean.ts", 0],
      ["eslint-plugin-actalog/rules/no-function-scope-static-literal.ts", 0],
      ["eslint-config/source-rules.ts", 0],
      ["vite.config.ts", 0],
    ] as const;
    await Promise.all(
      paths.map(async ([filePath, expected]) => {
        const config = placementConfigSchema.parse(
          await linter.calculateConfigForFile(filePath),
        );
        expect({ [filePath]: config.rules[PLACEMENT_RULE]?.[0] ?? 0 }).toEqual({
          [filePath]: expected,
        });
      }),
    );
  });

  it.each([
    ".output/server/index.mjs",
    ".vercel/output/index.mjs",
    "coverage/index.ts",
    "playwright-report/index.js",
    "test-results/result.js",
    "eslint-plugin-actalog/fixtures/negative/no-server-try-catch.ts",
    "src/routeTree.gen.ts",
  ])("ignores %s through ESLint global ignores", async (filePath) => {
    expect(await linter.isPathIgnored(filePath)).toBe(true);
  });

  it("rejects classes and accepts factories and Error instances", async () => {
    const [accepted] = await linter.lintText(
      "export const createService = () => ({ run: () => true });\nexport const createServiceError = (message: string, cause: unknown) => new Error(message, { cause });",
      { filePath: "src/policy.mod.ts" },
    );
    const [rejected] = await linter.lintText(
      "export class Service {}\nexport const ServiceExpression = class {};\nexport class ServiceError extends Error {}",
      { filePath: "src/policy.mod.ts" },
    );

    expect.assert(accepted != null && rejected != null);
    expect(accepted.messages).toEqual([]);
    const diagnostic = {
      ruleId: RULE_IDS.RestrictedSyntax,
      message:
        "This declaration uses class syntax. Replace it with plain functions and objects. Use a factory function such as `const createService = () => ({ run: () => true })` when code must create an object. Plain functions and objects keep dependencies and mutable state explicit. The rule has no class exceptions, including classes that extend `Error`.",
    };
    expect(
      rejected.messages.map(({ ruleId, message }) => ({ ruleId, message })),
    ).toEqual([diagnostic, diagnostic, diagnostic]);
  });

  it("rejects lifecycle hook names and accepts work-specific hooks", async () => {
    const [accepted] = await linter.lintText(
      'export function useWindowResize() {}\nexport function useMountain() {}\nexport const useMountedState = () => {};\nexport const useOnceMore = 1;\nexport const useMount = "event";',
      { filePath: "src/policy.mod.ts" },
    );
    const [rejected] = await linter.lintText(
      "export function useMount() {}\nexport const useOnce = () => {};\nexport const useInit = function () {};\nexport const useMountUploader = () => {};",
      { filePath: "src/policy.mod.ts" },
    );

    expect.assert(accepted != null && rejected != null);
    expect(accepted.messages).toEqual([]);
    const diagnostic = {
      ruleId: RULE_IDS.RestrictedSyntax,
      message:
        "This hook name describes mount timing instead of synchronized work. Name the hook for the external system it keeps in sync, for example `useWindowResize`.",
    };
    expect(
      rejected.messages.map(({ ruleId, message }) => ({ ruleId, message })),
    ).toEqual([diagnostic, diagnostic, diagnostic, diagnostic]);
  });

  it("rejects dynamic Query imports and accepts static Query and other dynamic imports", async () => {
    const [accepted] = await linter.lintText(
      `import { useSuspenseQuery } from "@tanstack/react-query";
export const loadZod = () => import("zod");
export const loadLocal = () => import("./x");
export const loadComputed = (name: string) => import(\`@tanstack/react-query/\${name}\`);`,
      { filePath: "src/policy.mod.ts" },
    );
    const [rejected] = await linter.lintText(
      'export const loadQuery = () => import("@tanstack/react-query");',
      { filePath: "src/policy.mod.ts" },
    );

    expect.assert(accepted != null && rejected != null);
    expect(accepted.messages).toEqual([]);
    expect(
      rejected.messages.map(({ ruleId, message }) => ({ ruleId, message })),
    ).toEqual([
      {
        ruleId: RULE_IDS.RestrictedSyntax,
        message:
          "Import @tanstack/react-query statically with named imports. A dynamic import exposes useQuery and hides it from the import restriction.",
      },
    ]);
  });

  it.each([
    "import(`@tanstack/react-query`)",
    'import("@tanstack/react-query/build/x")',
    'import("zod/v4")',
    'import("neverthrow/dist/x")',
  ])("rejects a restricted source in %s", async (code) => {
    const [result] = await linter.lintText(code, {
      filePath: "src/policy.mod.ts",
    });

    expect.assert(result != null);
    expect(result.messages).toEqual([
      expect.objectContaining({ ruleId: RULE_IDS.RestrictedSyntax }),
    ]);
  });

  it("rejects IIFEs and accepts named calls and inline callbacks", async () => {
    const [accepted] = await linter.lintText(
      "const run = () => [1].map((value) => value);\nrun();",
      { filePath: "src/policy.mod.ts" },
    );
    const [rejected] = await linter.lintText(
      "(function () {})();\n(() => {})();",
      { filePath: "src/policy.mod.ts" },
    );

    expect.assert(accepted != null && rejected != null);
    expect(accepted.messages).toEqual([]);
    const diagnostic = {
      ruleId: RULE_IDS.RestrictedSyntax,
      message:
        "An immediately invoked function hides a one-off operation behind an anonymous call. Declare a named function, then call that name. Keep anonymous callbacks inline only when you pass or store them.",
    };
    expect(
      rejected.messages.map(({ ruleId, message }) => ({ ruleId, message })),
    ).toEqual([diagnostic, diagnostic]);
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
