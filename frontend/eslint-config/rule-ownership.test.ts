import { readFileSync } from "node:fs";
import path from "node:path";

import { ESLint } from "eslint";
import oxlint from "eslint-plugin-oxlint";
import { beforeAll, describe, expect, it } from "vitest";
import * as z from "zod";

import { SEVERITY_LEVELS } from "./constants.ts";
import ESLINT_ONLY_RULES from "./eslint-only-rules.json" with { type: "json" };
import { addOxlintAliasDisables } from "./oxlint-aliases.ts";
import { CONFIG_LOAD_TIMEOUT_MS } from "./syntax-linter.ts";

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
const ACTIVATION_RULE_IDS = new Set([
  "unicorn/no-array-callback-reference",
  "no-misleading-character-class",
  "unicorn/prefer-regexp-test",
  "eqeqeq",
  "import-x/no-absolute-path",
  "@typescript-eslint/no-mixed-enums",
  "n/no-path-concat",
  "jsx-a11y-x/aria-role",
  "vitest/no-disabled-tests",
  "vitest/no-focused-tests",
]);
const diagnosticLinter = new ESLint({
  cwd: frontendDirectory,
  ruleFilter: ({ ruleId }) => ACTIVATION_RULE_IDS.has(ruleId),
});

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

const activationCases = [
  [
    "the bridge preserves source callback, regex, null, import and enum diagnostics",
    {
      filePath: "src/start.ts",
      code: [
        "values.list.map(formatValue);",
        String.raw`const pattern = "[a\u0301]"; new RegExp(pattern, "u");`,
        'if ("sample".match(/s/u)) run();',
        "const strict = value === null;",
        "const loose = value == null;",
        'export {value} from "/absolute/file";',
        'enum Filter { Yes = 1, No = "no" }',
      ].join("\n"),
      expected: [
        { ruleId: "unicorn/no-array-callback-reference", line: 1 },
        { ruleId: "no-misleading-character-class", line: 2 },
        { ruleId: "unicorn/prefer-regexp-test", line: 3 },
        { ruleId: "eqeqeq", line: 4 },
        { ruleId: "import-x/no-absolute-path", line: 6 },
        { ruleId: "@typescript-eslint/no-mixed-enums", line: 7 },
      ],
    },
  ],
  [
    "scripts reject path concatenation with import.meta.dirname",
    {
      filePath: "scripts/write-oxlintrc.ts",
      code: 'export const file = import.meta.dirname + "/file";',
      expected: [{ ruleId: "n/no-path-concat", line: 1 }],
    },
  ],
  [
    "TSX source rejects an invalid ARIA role",
    {
      filePath: "src/router.tsx",
      code: 'export const view = <div role="nonsense" />;',
      expected: [{ ruleId: "jsx-a11y-x/aria-role", line: 1 }],
    },
  ],
  [
    "script tests reject skip and only options but allow ordinary tests",
    {
      filePath: "scripts/oxlint-parity/oxlint-runner.test.ts",
      code: [
        'import { expect, it } from "vitest";',
        'it("runs an ordinary test", () => { expect(value).toBe(true); });',
        'it("skips a test", { skip: true }, () => { expect(value).toBe(true); });',
        'it("focuses a test", { only: true }, () => { expect(value).toBe(true); });',
      ].join("\n"),
      expected: [
        { ruleId: "vitest/no-disabled-tests", line: 3 },
        { ruleId: "vitest/no-focused-tests", line: 4 },
      ],
    },
  ],
] as const;

const toExpectedErrors = (
  expected: (typeof activationCases)[number][1]["expected"],
) => expected.map((report) => ({ ...report, severity: SEVERITY_LEVELS.Error }));

const enabledSeverities: ReadonlySet<unknown> = new Set([
  "warn",
  "error",
  "deny",
  1,
  SEVERITY_LEVELS.Error,
]);

const overrides = (oxlintConfig.overrides ?? []).map(
  ({ files, rules }, index) => ({
    files,
    index,
    scope: files.join(", "),
    rules: rules ?? {},
  }),
);

const generatedBlocks = [
  { scope: "root", rules: oxlintConfig.rules },
  ...overrides,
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
  const matchingOverrides = overrides.filter(({ files }) =>
    files.some((glob) => path.matchesGlob(file, glob)),
  );
  const key = matchingOverrides.map(({ index }) => index).join(",");
  const cached = oxlintOwnership.get(key);
  if (cached != null) return cached;

  const ownership = getOxlintOwnership(
    Object.fromEntries([
      ...Object.entries(oxlintConfig.rules),
      ...matchingOverrides.flatMap(({ rules }) => Object.entries(rules)),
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

  it.for(activationCases)(
    "%s",
    { timeout: CONFIG_LOAD_TIMEOUT_MS },
    async ([, { filePath, code, expected }]) => {
      const [result] = await diagnosticLinter.lintText(code, { filePath });

      expect.assert(result != null);
      expect(result.fatalErrorCount).toBe(0);
      expect(result.messages).toMatchObject(toExpectedErrors(expected));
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
