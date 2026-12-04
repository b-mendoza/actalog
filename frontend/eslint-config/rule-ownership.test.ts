import { readFileSync } from "node:fs";
import path from "node:path";

import { ESLint } from "eslint";
import oxlint from "eslint-plugin-oxlint";
import { beforeAll, describe, expect, it } from "vitest";
import * as z from "zod";

import { SEVERITY_LEVELS } from "./constants.ts";
import { listLintableFiles } from "./lintable-files.ts";
import { addOxlintAliasDisables } from "./oxlint-aliases.ts";

const frontendDirectory = path.join(import.meta.dirname, "..");
const rulesSchema = z.looseObject({});
const oxlintOverrideSchema = z.object({
  files: z.array(z.string().trim()),
  rules: rulesSchema.optional(),
});
const oxlintConfigSchema = z.object({
  rules: rulesSchema,
  overrides: z.array(oxlintOverrideSchema).optional(),
});
const eslintConfigSchema = z.object({ rules: rulesSchema });

const oxlintConfigText = readFileSync(
  path.join(frontendDirectory, ".oxlintrc.json"),
  "utf-8",
);
const oxlintConfig = oxlintConfigSchema.parse(JSON.parse(oxlintConfigText));
const linter = new ESLint({ cwd: frontendDirectory });
const CONFIG_LOAD_TIMEOUT_MS = 30_000;

const representativeFiles = [
  "src/start.ts",
  "src/routes/index.tsx",
  "src/example.mod.test.tsx",
  "src/example.mod.server.test.ts",
  "e2e/analytics.test.ts",
  "scripts/write-oxlintrc.ts",
  "eslint-plugin-actalog/rules/no-module-scope-time.ts",
  "playwright.config.ts",
  "eslint-config/syntax-rules.test.ts",
];

const eslintOnlyRules = [
  "unicorn/no-array-callback-reference",
  "no-misleading-character-class",
  "unicorn/prefer-string-raw",
  "unicorn/prefer-regexp-test",
  "unicorn/filename-case",
  "no-restricted-imports",
  "no-restricted-syntax",
  "no-restricted-globals",
  "import/no-absolute-path",
];

const distinctRulePairs: Record<string, string> = {
  // SonarJS also checks RegExp patterns held in constants.
  "sonarjs/no-control-regex": "no-control-regex",
  // SonarJS reports fallthrough with a marker inside a case block. Oxlint accepts it.
  "sonarjs/no-fallthrough": "no-fallthrough",
  // React checks hook dependency arrays. TanStack checks query keys against query functions.
  "@tanstack/query/exhaustive-deps": "react/exhaustive-deps",
  // Unicorn also checks local default exports. The import rule also checks type imports.
  "unicorn/no-named-default": "import/no-named-default",
  // Unicorn needs a known, non-global RegExp. The type-aware rule also checks strings.
  "unicorn/prefer-regexp-exec": "typescript/prefer-regexp-exec",
  // React X catches setters in IIFEs. Oxlint follows calls to async functions.
  "@eslint-react/set-state-in-effect": "react/set-state-in-effect",
  // React X globals catches property writes that Oxlint assigns to immutability.
  "@eslint-react/globals": "react/globals",
  // React X tracks nested writes through spreads. Oxlint tracks direct aliases.
  "@eslint-react/immutability": "react/immutability",
  // React X checks repeated initialization. Oxlint checks destructuring in render.
  "@eslint-react/refs": "react/refs",
};

const enabledSeverities: ReadonlySet<unknown> = new Set([
  "warn",
  "error",
  "deny",
  1,
  SEVERITY_LEVELS.Error,
]);

const getEnabledRules = (rules: Record<string, unknown>) =>
  Object.entries(rules)
    .filter(([, value]) => {
      const severity: unknown = Array.isArray(value) ? value[0] : value;
      return enabledSeverities.has(severity);
    })
    .map(([rule]) => rule);

const getOxlintRules = (file: string) => {
  const matchingOverrides = (oxlintConfig.overrides ?? []).filter(({ files }) =>
    files.some((glob) => path.matchesGlob(file, glob)),
  );
  return Object.fromEntries([
    ...Object.entries(oxlintConfig.rules),
    ...matchingOverrides.flatMap(({ rules }) => Object.entries(rules ?? {})),
  ]);
};

const getEslintEnabledRules = async (file: string) => {
  const config = eslintConfigSchema.parse(
    await linter.calculateConfigForFile(file),
  );
  return getEnabledRules(config.rules);
};

const getNativeEslintIds = (rules: Record<string, unknown>) => {
  const bridge = oxlint.buildFromOxlintConfig(
    {
      plugins: [],
      categories: { correctness: "off" },
      rules,
    },
    { typeAware: true },
  );
  return new Set(
    bridge.flatMap((config) =>
      Object.keys(addOxlintAliasDisables(config.rules ?? {})),
    ),
  );
};

const lastSegment = (rule: string) => rule.slice(rule.lastIndexOf("/") + 1);

const findSameNameRules = (eslintRule: string, oxlintRules: string[]) =>
  oxlintRules
    .filter(
      (oxlintRule) =>
        lastSegment(oxlintRule) === lastSegment(eslintRule) &&
        distinctRulePairs[eslintRule] !== oxlintRule,
    )
    .map((oxlintRule) => `${eslintRule} / ${oxlintRule}`);

describe("lint rule ownership", () => {
  beforeAll(async () => {
    await linter.calculateConfigForFile("src/start.ts");
  }, CONFIG_LOAD_TIMEOUT_MS);

  it(
    "checks every file selected by ESLint",
    async () => {
      const selectionLinter = new ESLint({
        cwd: frontendDirectory,
        overrideConfig: {
          languageOptions: { parserOptions: { projectService: false } },
        },
        ruleFilter: () => false,
      });
      const results = await selectionLinter.lintFiles(["."]);
      const eslintFiles = new Set(
        results.map(({ filePath }) =>
          path.relative(frontendDirectory, filePath).split(path.sep).join("/"),
        ),
      );

      const lintableFiles = await listLintableFiles(frontendDirectory, linter);

      expect(lintableFiles.length).toBeGreaterThan(0);
      expect(lintableFiles).toHaveLength(eslintFiles.size);
      expect(new Set(lintableFiles)).toEqual(eslintFiles);
    },
    CONFIG_LOAD_TIMEOUT_MS,
  );

  it.each(representativeFiles)(
    "gives each mapped native rule one owner in %s",
    async (file) => {
      const eslintEnabled = await getEslintEnabledRules(file);
      const nativeEslintIds = getNativeEslintIds(getOxlintRules(file));

      expect(eslintEnabled.filter((rule) => nativeEslintIds.has(rule))).toEqual(
        [],
      );
    },
  );

  it.each(representativeFiles)(
    "gives each rule with the same name one owner in %s",
    async (file) => {
      const eslintEnabled = await getEslintEnabledRules(file);
      const oxlintEnabled = getEnabledRules(getOxlintRules(file));

      expect(
        eslintEnabled.flatMap((rule) => findSameNameRules(rule, oxlintEnabled)),
      ).toEqual([]);
    },
  );

  it.each(eslintOnlyRules)("runs %s only in ESLint", async (rule) => {
    const file =
      rule === "no-restricted-globals"
        ? "src/example.mod.test.tsx"
        : "src/start.ts";
    const eslintRule =
      rule === "import/no-absolute-path" ? "import-x/no-absolute-path" : rule;
    const blocks = [oxlintConfig, ...(oxlintConfig.overrides ?? [])];

    expect(await getEslintEnabledRules(file)).toContain(eslintRule);
    expect(blocks.some(({ rules }) => Object.hasOwn(rules ?? {}, rule))).toBe(
      false,
    );
  });
});
