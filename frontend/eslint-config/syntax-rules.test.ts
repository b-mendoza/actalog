import { beforeAll, describe, expect, it } from "vitest";
import * as z from "zod";

import { SEVERITY_LEVELS } from "./constants.ts";
import type { SyntaxCase } from "./syntax-cases.ts";
import {
  globalRuleCases,
  globalSyntaxCases,
  RULE_IDS,
} from "./syntax-cases.ts";
import { CONFIG_LOAD_TIMEOUT_MS, createSyntaxLinter } from "./syntax-linter.ts";

const PLACEMENT_RULE = "actalog/no-function-scope-static-literal";
const placementSettingSchema = z.tuple([z.number()]).optional();
const placementConfigSchema = z.object({
  rules: z.object({ [PLACEMENT_RULE]: placementSettingSchema }),
});
const SYNTAX_RULE_IDS = new Set(Object.values(RULE_IDS));

const allowedFilePaths = [
  ["allows server test names", "src/plain.mod.server.test.ts"],
  ["allows TSX tests without JSX", "src/policy.mod.test.tsx"],
  ["allows JavaScript names without mod", "src/policy.js"],
  [
    "allows kebab-case folder and file names",
    "src/good-folder/good-file.mod.ts",
  ],
  ["allows route folder names", "src/routes/BadFolder/index.tsx"],
  ["allows route file names", "src/routes/BadFolder/BadName.tsx"],
] as const;
const moduleFileNamePaths = [
  ["rejects the test.server suffix order", "src/d-test.mod.test.server.ts"],
  ["rejects nested router names without mod", "src/nested/router.tsx"],
  ["rejects test helper names without mod", "src/tests/utils/helper.ts"],
  ["rejects CJS names without mod", "src/policy.cts"],
  ["rejects ESM names without mod", "src/policy.mts"],
] as const;
const kebabCasePaths = [
  [
    "rejects deep PascalCase folder names",
    "src/shared/libs/BadFolder/nested/good-file.mod.ts",
  ],
  [
    "rejects PascalCase folder names outside src",
    "eslint-config/BadFolder/good-file.ts",
  ],
  ["rejects non-route PascalCase file names", "src/good-folder/BadName.mod.ts"],
] as const;

const cases: readonly SyntaxCase[] = [
  ...globalSyntaxCases,
  [
    "rejects source names without mod with the module-name repair",
    "src/a-plain.ts",
    [
      {
        ruleId: RULE_IDS.ModuleFileName,
        message:
          "This source file does not use a module file name. Rename it to use .mod.ts, .mod.tsx, .mod.server.ts, .mod.test.ts, .mod.test.tsx, or .mod.server.test.ts and update its imports.",
      },
    ],
  ],
  ...globalRuleCases,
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
  ...allowedFilePaths.map(([name, filePath]): SyntaxCase => [
    name,
    filePath,
    [],
  ]),
  ...moduleFileNamePaths.map(([name, filePath]): SyntaxCase => [
    name,
    filePath,
    [RULE_IDS.ModuleFileName],
  ]),
  ...kebabCasePaths.map(([name, filePath]): SyntaxCase => [
    name,
    filePath,
    [RULE_IDS.FilenameCase],
  ]),
];

describe("effective syntax and filename policies after the Oxlint bridge", () => {
  const linter = createSyntaxLinter(SYNTAX_RULE_IDS);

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
    "eslint-plugin-actalog/fixtures/negative/no-test-instanceof-assertion.ts",
    "src/routeTree.gen.ts",
  ])("ignores %s through ESLint global ignores", async (filePath) => {
    expect(await linter.isPathIgnored(filePath)).toBe(true);
  });

  it.each<SyntaxCase>(cases)(
    "%s in %s",
    async (
      ...[_name, filePath, diagnostics, code = "export {};"]: SyntaxCase
    ) => {
      const [result] = await linter.lintText(code, { filePath });

      expect.assert(result != null);
      expect(result.fatalErrorCount).toBe(0);
      expect(
        result.messages.map(({ ruleId, message }, index) =>
          typeof diagnostics[index] === "string" ? ruleId : { ruleId, message },
        ),
      ).toEqual(diagnostics);
    },
  );
});
