import { readFileSync } from "node:fs";
import path from "node:path";

import { ESLint } from "eslint";
import oxlint from "eslint-plugin-oxlint";
import { beforeAll, describe, expect, it } from "vitest";
import * as z from "zod";

import { SEVERITY_LEVELS } from "./constants.ts";
import { listLintableFiles } from "./lintable-files.ts";
import { addOxlintAliasDisables } from "./oxlint-aliases.ts";
import { ESLINT_ONLY_RULES } from "./policy.ts";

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

const parityOwners = [
  { oxlintRule: "eqeqeq", eslintRule: "eqeqeq", file: "src/start.ts" },
  {
    oxlintRule: "node/no-path-concat",
    eslintRule: "n/no-path-concat",
    file: "scripts/write-oxlintrc.ts",
  },
  {
    oxlintRule: "jsx-a11y/aria-role",
    eslintRule: "jsx-a11y-x/aria-role",
    file: "src/router.tsx",
  },
  {
    oxlintRule: "typescript/no-mixed-enums",
    eslintRule: "@typescript-eslint/no-mixed-enums",
    file: "src/start.ts",
  },
  {
    oxlintRule: "vitest/no-focused-tests",
    eslintRule: "vitest/no-focused-tests",
    file: "src/example.mod.test.tsx",
  },
];

const scriptTestCases = [
  { name: "an ordinary test", options: "", ruleIds: [] },
  {
    name: "a skipped test",
    options: "{ skip: true }, ",
    ruleIds: ["vitest/no-disabled-tests"],
  },
  {
    name: "a focused test",
    options: "{ only: true }, ",
    ruleIds: ["vitest/no-focused-tests"],
  },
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
  // Unicorn checks lastIndexOf and some. The type-aware rule also checks RegExp.test calls.
  "unicorn/prefer-includes": "typescript/prefer-includes",
  // Unicorn checks iterable copies. The core rule checks calls to Function.apply.
  "unicorn/prefer-spread": "prefer-spread",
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

const indexedOverrides = (oxlintConfig.overrides ?? []).map(
  (override, index) => ({
    override,
    index,
  }),
);

const lastSegment = (rule: string) => rule.slice(rule.lastIndexOf("/") + 1);

const getOxlintOwnership = (rules: Record<string, unknown>) => ({
  nativeEslintIds: getNativeEslintIds(rules),
  oxlintRulesByName: Map.groupBy(getEnabledRules(rules), lastSegment),
});

const oxlintOwnership = new Map<
  string,
  ReturnType<typeof getOxlintOwnership>
>();

const getFileOxlintOwnership = (file: string) => {
  const matchingOverrides = indexedOverrides.filter(({ override }) =>
    override.files.some((glob) => path.matchesGlob(file, glob)),
  );
  const key = matchingOverrides.map(({ index }) => index).join(",");
  const cached = oxlintOwnership.get(key);
  if (cached != null) return cached;

  const ownership = getOxlintOwnership(
    Object.fromEntries([
      ...Object.entries(oxlintConfig.rules),
      ...matchingOverrides.flatMap(({ override }) =>
        Object.entries(override.rules ?? {}),
      ),
    ]),
  );
  oxlintOwnership.set(key, ownership);
  return ownership;
};

const findMappedRuleConflicts = async (file: string) => {
  const eslintEnabled = await getEslintEnabledRules(file);
  const { nativeEslintIds } = getFileOxlintOwnership(file);
  return eslintEnabled
    .filter((rule) => nativeEslintIds.has(rule))
    .map((rule) => `${file}: ${rule}`);
};

const findSameNameRuleConflicts = async (file: string) => {
  const eslintEnabled = await getEslintEnabledRules(file);
  const { oxlintRulesByName } = getFileOxlintOwnership(file);
  return eslintEnabled.flatMap((eslintRule) =>
    (oxlintRulesByName.get(lastSegment(eslintRule)) ?? [])
      .filter((oxlintRule) => distinctRulePairs[eslintRule] !== oxlintRule)
      .map((oxlintRule) => `${file}: ${eslintRule} / ${oxlintRule}`),
  );
};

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

  it("gives each mapped native rule one owner in every lintable file", async () => {
    const lintableFiles = await listLintableFiles(frontendDirectory, linter);
    const conflicts = await Promise.all(
      lintableFiles.map(async (file) => findMappedRuleConflicts(file)),
    );

    expect(conflicts.flat()).toEqual([]);
  });

  it("gives each rule with the same name one owner in every lintable file", async () => {
    const lintableFiles = await listLintableFiles(frontendDirectory, linter);
    const conflicts = await Promise.all(
      lintableFiles.map(async (file) => findSameNameRuleConflicts(file)),
    );

    expect(conflicts.flat()).toEqual([]);
  });

  it.each(parityOwners)(
    "runs $oxlintRule only under the ESLint policy",
    async ({ oxlintRule, eslintRule, file }) => {
      expect(await getEslintEnabledRules(file)).toContain(eslintRule);
      expect(
        [oxlintConfig, ...(oxlintConfig.overrides ?? [])].some(({ rules }) =>
          Object.hasOwn(rules ?? {}, oxlintRule),
        ),
      ).toBe(false);
    },
  );

  it.each(scriptTestCases)(
    "reports the expected Vitest diagnostics for $name under scripts",
    async ({ options, ruleIds }) => {
      const [result] = await linter.lintText(
        `import path from "node:path";

import { expect, it } from "vitest";

it("returns the file extension", ${options}() => {
  expect(path.extname("runner.ts")).toBe(".ts");
});`,
        { filePath: "scripts/oxlint-parity/oxlint-runner.test.ts" },
      );

      expect.assert(result != null);
      expect(result.messages.map(({ ruleId }) => ruleId)).toEqual(ruleIds);
    },
  );

  it("does not enable ESLint-only rules in the generated Oxlint config", () => {
    const blocks = [
      { scope: "root", rules: oxlintConfig.rules },
      ...(oxlintConfig.overrides ?? []).map(({ files, rules }) => ({
        scope: files.join(", "),
        rules,
      })),
    ];
    const conflicts: string[] = [];
    for (const { scope, rules } of blocks) {
      const enabledRules = getEnabledRules(rules ?? {});
      for (const rule of enabledRules) {
        if (ESLINT_ONLY_RULES.has(rule)) {
          conflicts.push(`${scope}: ${rule}`);
        }
      }
    }

    expect(conflicts).toEqual([]);
  });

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
