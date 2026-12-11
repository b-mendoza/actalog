import { readFileSync } from "node:fs";
import path from "node:path";

import { ESLint } from "eslint";
import oxlint from "eslint-plugin-oxlint";
import { beforeAll, describe, expect, it } from "vitest";
import * as z from "zod";

import { SEVERITY_LEVELS } from "./constants.ts";
import ESLINT_ONLY_RULES from "./eslint-only-rules.json" with { type: "json" };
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

type EslintOwner = [nativeRule: string, eslintRule: string, file: string];

const eslintOnlyOwners: readonly EslintOwner[] = [
  [
    "unicorn/no-array-callback-reference",
    "unicorn/no-array-callback-reference",
    "src/start.ts",
  ],
  [
    "no-misleading-character-class",
    "no-misleading-character-class",
    "src/start.ts",
  ],
  ["unicorn/prefer-string-raw", "unicorn/prefer-string-raw", "src/start.ts"],
  ["unicorn/prefer-regexp-test", "unicorn/prefer-regexp-test", "src/start.ts"],
  ["unicorn/filename-case", "unicorn/filename-case", "src/start.ts"],
  ["no-restricted-imports", "no-restricted-imports", "src/start.ts"],
  ["no-restricted-syntax", "no-restricted-syntax", "src/start.ts"],
  [
    "no-restricted-globals",
    "no-restricted-globals",
    "src/example.mod.test.tsx",
  ],
  ["import/no-absolute-path", "import-x/no-absolute-path", "src/start.ts"],
  ["eqeqeq", "eqeqeq", "src/start.ts"],
  ["node/no-path-concat", "n/no-path-concat", "scripts/write-oxlintrc.ts"],
  ["jsx-a11y/aria-role", "jsx-a11y-x/aria-role", "src/router.tsx"],
  [
    "typescript/no-mixed-enums",
    "@typescript-eslint/no-mixed-enums",
    "src/start.ts",
  ],
  [
    "vitest/no-focused-tests",
    "vitest/no-focused-tests",
    "src/example.mod.test.tsx",
  ],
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

const generatedBlocks = [
  { scope: "root", rules: oxlintConfig.rules },
  ...(oxlintConfig.overrides ?? []).map(({ files, rules }) => ({
    scope: files.join(", "),
    rules: rules ?? {},
  })),
];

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

const findRuleConflicts = async (filePath: string) => {
  const file = path
    .relative(frontendDirectory, filePath)
    .split(path.sep)
    .join("/");
  const eslintRules = await getEslintEnabledRules(file);
  const { nativeEslintIds, oxlintRulesByName } = getFileOxlintOwnership(file);
  return {
    mapped: eslintRules
      .filter((rule) => nativeEslintIds.has(rule))
      .map((rule) => `${file}: ${rule}`),
    sameName: eslintRules.flatMap((eslintRule) =>
      (oxlintRulesByName.get(lastSegment(eslintRule)) ?? [])
        .filter((oxlintRule) => distinctRulePairs[eslintRule] !== oxlintRule)
        .map((oxlintRule) => `${file}: ${eslintRule} / ${oxlintRule}`),
    ),
  };
};

describe("lint rule ownership", () => {
  beforeAll(async () => {
    await linter.calculateConfigForFile("src/start.ts");
  }, CONFIG_LOAD_TIMEOUT_MS);

  it(
    "gives mapped rules and same-name rules one owner in every file ESLint selects",
    async () => {
      const selectionLinter = new ESLint({
        cwd: frontendDirectory,
        overrideConfig: {
          languageOptions: { parserOptions: { projectService: false } },
        },
        ruleFilter: () => false,
      });
      const results = await selectionLinter.lintFiles(["."]);
      expect(results.length).toBeGreaterThan(0);

      const conflicts = await Promise.all(
        results.map(async ({ filePath }) => findRuleConflicts(filePath)),
      );

      expect(conflicts.flatMap(({ mapped }) => mapped)).toEqual([]);
      expect(conflicts.flatMap(({ sameName }) => sameName)).toEqual([]);
    },
    CONFIG_LOAD_TIMEOUT_MS,
  );

  it.each<EslintOwner>(eslintOnlyOwners)(
    "runs %s only in ESLint as %s for %s",
    async (nativeRule, eslintRule, file) => {
      expect(await getEslintEnabledRules(file)).toContain(eslintRule);
      expect(
        generatedBlocks.some(({ rules }) => Object.hasOwn(rules, nativeRule)),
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
    CONFIG_LOAD_TIMEOUT_MS,
  );

  it("does not enable ESLint-only rules in the generated Oxlint config", () => {
    const conflicts: string[] = [];
    for (const { scope, rules } of generatedBlocks) {
      const enabledRules = getEnabledRules(rules);
      for (const rule of enabledRules) {
        if (Object.hasOwn(ESLINT_ONLY_RULES, rule)) {
          conflicts.push(`${scope}: ${rule}`);
        }
      }
    }

    expect(conflicts).toEqual([]);
  });
});
