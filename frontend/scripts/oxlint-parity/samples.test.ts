import { describe, expect, it } from "vitest";

import { runEslintOnCase } from "./eslint-runner.ts";
import { runOxlintOnGroup } from "./oxlint-runner.ts";
import type { CapturedCase } from "./types.ts";

const EMPTY_OPTIONS: CapturedCase["options"] = [];

const KNOWN_MISS_SAMPLES = [
  {
    code: "export const value = 1;\n",
    eslintRule: "unicorn/filename-case",
    expectedOxlint: "unsupported-option" as const,
    filename: "BadDir/good-file.ts",
    id: "unicorn-filename-case-directory-names",
    options: [
      {
        case: "kebabCase",
        checkDirectories: true,
        directoryRoots: [],
      },
    ] as CapturedCase["options"],
    oxlintRule: "unicorn/filename-case",
  },
  {
    code: 'export { foo } from "/abs/path";\n',
    eslintRule: "import-x/no-absolute-path",
    filename: "re-export.ts",
    id: "import-no-absolute-path-re-export",
    oxlintRule: "import/no-absolute-path",
  },
  {
    code: 'export const load = () => import("/abs/path");\n',
    eslintRule: "import-x/no-absolute-path",
    filename: "dynamic-import.ts",
    id: "import-no-absolute-path-dynamic-import",
    oxlintRule: "import/no-absolute-path",
  },
  {
    code: 'import foo = require("/abs/path");\nexport { foo };\n',
    eslintRule: "import-x/no-absolute-path",
    filename: "import-equals.ts",
    id: "import-no-absolute-path-ts-import-equals",
    oxlintRule: "import/no-absolute-path",
  },
  {
    code: "export const plain = String.raw`hello`;\n",
    eslintRule: "unicorn/prefer-string-raw",
    filename: "plain-text.ts",
    id: "unicorn-prefer-string-raw-plain-text",
    oxlintRule: "unicorn/prefer-string-raw",
  },
  {
    code: 'const pattern = "[A\\u0301]";\nexport const re = new RegExp(pattern);\n',
    eslintRule: "no-misleading-character-class",
    filename: "constant-pattern.ts",
    id: "no-misleading-character-class-constant-pattern",
    oxlintRule: "no-misleading-character-class",
  },
  {
    code: 'export const ok = Boolean("hello".match(/e/));\n',
    eslintRule: "unicorn/prefer-regexp-test",
    filename: "string-literal.ts",
    id: "unicorn-prefer-regexp-test-string-literal",
    oxlintRule: "unicorn/prefer-regexp-test",
  },
  {
    code: 'const fn = (value: string) => value;\nconst data = { list: ["a", "b"] };\nexport const out = data.list.map(fn);\n',
    eslintRule: "unicorn/no-array-callback-reference",
    filename: "member-receiver.ts",
    id: "unicorn-no-array-callback-reference-member-receiver",
    oxlintRule: "unicorn/no-array-callback-reference",
  },
  {
    code: 'const pattern = "\\x1f";\nexport const re = new RegExp(pattern);\n',
    eslintRule: "sonarjs/no-control-regex",
    filename: "control-regex-constant.ts",
    id: "no-control-regex-constant-pattern-vs-sonarjs",
    oxlintRule: "no-control-regex",
  },
  {
    code: "declare function doWork(): void;\nexport const check = (x: number) => {\n  switch (x) {\n    case 1: {\n      doWork();\n      // falls through\n    }\n    case 2:\n      return 2;\n    default:\n      return 0;\n  }\n};\n",
    eslintRule: "sonarjs/no-fallthrough",
    filename: "fallthrough-marker-in-block.ts",
    id: "no-fallthrough-marker-inside-block-vs-sonarjs",
    oxlintRule: "no-fallthrough",
  },
];

const SAMPLES = KNOWN_MISS_SAMPLES.map((sample) => ({
  expectedOxlint: "miss" as const,
  options: EMPTY_OPTIONS,
  ...sample,
}));

describe("known Oxlint parity samples", () => {
  it.each(SAMPLES)(
    "$id: ESLint ($eslintRule) reports and Oxlint ($oxlintRule) yields $expectedOxlint",
    async (sample) => {
      const testCase = {
        caseHash: sample.id,
        code: sample.code,
        filename: sample.filename,
        hasCustomParser: false,
        kind: "invalid" as const,
        options: sample.options,
        rule: sample.oxlintRule,
      };

      const eslintResult = runEslintOnCase({
        eslintRuleId: sample.eslintRule,
        testCase,
        typeAware: false,
      });

      expect(
        eslintResult,
        `Expected a clean ESLint run with a ${sample.eslintRule} diagnostic`,
      ).toEqual({ parseError: false, reported: true });

      const oxlintGroup = await runOxlintOnGroup({
        cases: [testCase],
        options: sample.options,
        oxlintRuleId: sample.oxlintRule,
        typeAware: false,
      });

      const expectedStatus =
        sample.expectedOxlint === "miss" ? "ok" : "unsupported-option";
      expect(
        oxlintGroup.status,
        `Unexpected Oxlint status for ${sample.id}: ${oxlintGroup.errorMessage ?? ""}`,
      ).toBe(expectedStatus);

      expect(
        oxlintGroup.parseErrorHashes.has(sample.id),
        `Oxlint could not parse sample ${sample.id}`,
      ).toBe(false);
      expect(
        oxlintGroup.reportedHashes.has(sample.id),
        `Oxlint now reports ${sample.oxlintRule} on sample ${sample.id}; ownership could move back from ${sample.eslintRule} to Oxlint`,
      ).toBe(false);
    },
  );
});
