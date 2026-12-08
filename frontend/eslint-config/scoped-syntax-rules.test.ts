import path from "node:path";

import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

import { SEVERITY_LEVELS } from "./constants.ts";

const RESTRICTED_SYNTAX_RULE = "no-restricted-syntax";
const CONFIG_LOAD_TIMEOUT_MS = 30_000;

const scopedRules = {
  playwrightWebServer: "actalog/no-playwright-web-server",
  moduleFileName: "actalog/require-module-file-name",
  serverModuleState: "actalog/no-server-module-state",
  serverTryCatch: "actalog/no-server-try-catch",
  testObjectType: "actalog/no-test-object-type",
  ruleContract: "actalog/require-rule-contract",
};
const scopedRuleIds = Object.values(scopedRules);
const lintedRules = new Set([RESTRICTED_SYNTAX_RULE, ...scopedRuleIds]);
type SyntaxScope = keyof typeof scopedRules;
const scopeCases: ReadonlyArray<[filePath: string, scopes: SyntaxScope[]]> = [
  ["eslint.config.ts", []],
  ["src/start.ts", []],
  ["src/router.tsx", []],
  ["src/tests/setup-test-environment.ts", []],
  ["src/domains/a.mod.ts", []],
  ["src/domains/a.mod.tsx", []],
  ["src/domains/a.js", []],
  ["src/domains/a.mts", ["moduleFileName"]],
  ["src/domains/a.server.ts", ["moduleFileName", "serverTryCatch"]],
  ["src/domains/a.mod.server.tsx", ["moduleFileName", "serverModuleState"]],
  ["src/domains/a.mod.server.ts", ["serverModuleState", "serverTryCatch"]],
  [
    "src/shared/database/a.server.ts",
    ["moduleFileName", "serverModuleState", "serverTryCatch"],
  ],
  ["src/shared/database/a.server.tsx", ["moduleFileName", "serverModuleState"]],
  ["src/routes/api/a.ts", ["serverModuleState"]],
  ["src/routes/api/a.server.ts", ["serverModuleState", "serverTryCatch"]],
  ["src/routes/a.server.ts", ["serverTryCatch"]],
  ["src/shared/middlewares/a.mod.ts", ["serverModuleState"]],
  ["src/shared/middlewares/a.ts", ["moduleFileName", "serverModuleState"]],
  [
    "src/shared/middlewares/a.mod.server.test.ts",
    ["serverModuleState", "testObjectType"],
  ],
  [
    "src/shared/middlewares/a.test.ts",
    ["moduleFileName", "serverModuleState", "testObjectType"],
  ],
  ["src/domains/a.mod.server.test.ts", ["testObjectType"]],
  ["src/domains/a.mod.test.ts", ["testObjectType"]],
  ["src/domains/a.mod.test.tsx", ["testObjectType"]],
  ["src/domains/a.test.mts", ["moduleFileName", "testObjectType"]],
  ["src/routes/api/a.test.ts", ["serverModuleState", "testObjectType"]],
  ["e2e/a.test.ts", ["testObjectType"]],
  ["playwright.config.ts", ["playwrightWebServer"]],
  ["e2e/playwright.config.ts", ["playwrightWebServer"]],
  ["src/routes/playwright.config.ts", ["playwrightWebServer"]],
  [
    "src/routes/api/playwright.config.ts",
    ["playwrightWebServer", "serverModuleState"],
  ],
  [
    "src/domains/playwright.config.ts",
    ["playwrightWebServer", "moduleFileName"],
  ],
  [
    "src/shared/middlewares/playwright.config.ts",
    ["playwrightWebServer", "moduleFileName", "serverModuleState"],
  ],
  ["eslint-plugin-actalog/rules/a.ts", ["ruleContract"]],
  ["eslint-plugin-actalog/rules/a.test.ts", ["ruleContract", "testObjectType"]],
  [
    "eslint-plugin-actalog/rules/playwright.config.ts",
    ["playwrightWebServer", "ruleContract"],
  ],
  ["eslint-plugin-actalog/rules/nested/a.ts", []],
];

describe("scoped syntax policies", () => {
  const linter = new ESLint({
    cwd: path.join(import.meta.dirname, ".."),
    overrideConfigFile: path.join(
      import.meta.dirname,
      "..",
      "eslint.config.ts",
    ),
    // Virtual paths need no TS project for syntax checks.
    overrideConfig: {
      languageOptions: { parserOptions: { projectService: false } },
    },
    ruleFilter: ({ ruleId }) => lintedRules.has(ruleId),
  });

  let globalSyntaxSetting: unknown = null;
  beforeAll(async () => {
    const config = await linter.calculateConfigForFile("eslint.config.ts");
    globalSyntaxSetting = config?.rules?.[RESTRICTED_SYNTAX_RULE];
  }, CONFIG_LOAD_TIMEOUT_MS);

  it.each(scopeCases)(
    "enables the scoped rules for %s",
    async (filePath, scopes) => {
      const config = await linter.calculateConfigForFile(filePath);
      expect.assert(config != null);
      const enabled = Object.fromEntries(
        scopedRuleIds.flatMap((ruleId) => {
          const severity = config.rules?.[ruleId]?.[0] ?? SEVERITY_LEVELS.Off;
          return severity === SEVERITY_LEVELS.Off
            ? []
            : [[ruleId, severity] as const];
        }),
      );

      expect(enabled).toEqual(
        Object.fromEntries(
          scopes.map(
            (scope) => [scopedRules[scope], SEVERITY_LEVELS.Error] as const,
          ),
        ),
      );

      expect(config.rules?.[RESTRICTED_SYNTAX_RULE]?.[0]).toBe(
        SEVERITY_LEVELS.Error,
      );
      expect(config.rules?.[RESTRICTED_SYNTAX_RULE]).toEqual(
        globalSyntaxSetting,
      );
    },
  );

  it("waives a server catch without waiving a class on the same line", async () => {
    const [result] = await linter.lintText(
      `// eslint-disable-next-line ${scopedRules.serverTryCatch} -- Test a policy waiver.
try { class Service {} } catch {}`,
      { filePath: "src/policy.mod.server.ts" },
    );

    expect.assert(result != null);
    expect(result.messages.map(({ ruleId }) => ruleId)).toEqual([
      RESTRICTED_SYNTAX_RULE,
    ]);
    expect(result.suppressedMessages.map(({ ruleId }) => ruleId)).toEqual([
      scopedRules.serverTryCatch,
    ]);
  });

  it("reports an unused server catch waiver as an error", async () => {
    const [result] = await linter.lintText(
      `// eslint-disable-next-line ${scopedRules.serverTryCatch} -- Test an unused waiver.
try {} finally {}`,
      { filePath: "src/policy.mod.server.ts" },
    );

    expect.assert(result != null);
    expect(result.messages).toMatchObject([
      {
        ruleId: null,
        severity: SEVERITY_LEVELS.Error,
        message: `Unused eslint-disable directive (no problems were reported from '${scopedRules.serverTryCatch}').`,
      },
    ]);
  });
});
