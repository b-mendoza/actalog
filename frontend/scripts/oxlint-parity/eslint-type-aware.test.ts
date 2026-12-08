import { describe, expect, it, onTestFinished, vi } from "vitest";

import { runTypeAwareEslintGroup } from "./eslint-type-aware.ts";
import { runInProcessParity } from "./parity-test-helpers.ts";
import type { CapturedCase } from "./types.ts";

// This test runs both type-aware linters as child processes.
const TYPE_AWARE_TIMEOUT_MS = 30_000;
vi.setConfig({ testTimeout: TYPE_AWARE_TIMEOUT_MS });

const TYPED_JS_RULE = "typescript/await-thenable";
const TYPED_JS_CONFIG = { [TYPED_JS_RULE]: "error" };
const TYPED_JS_FILES = {
  "typescript-eslint": {
    "packages/eslint-plugin/tests/rules/await-thenable.test.ts": `
      import { RuleTester } from "@typescript-eslint/rule-tester";
      new RuleTester().run("await-thenable", {}, {
        valid: [],
        invalid: [
          { filename: "fixture.mts", code: 'declare global { var parityNonThenable: number; } export async function run() { await "not a promise"; }', errors: [{ messageId: "await" }] },
          { filename: "fixture.cts", code: "export async function run() { await 1; }", errors: [{ messageId: "await" }] },
          { filename: "fixture.js", code: "async function run() { await parityNonThenable; }", errors: [{ messageId: "await" }] },
          { filename: "fixture.jsx", code: "async function run() { await 1; return <div />; }", errors: [{ messageId: "await" }] },
          { filename: "fixture.mjs", code: "export async function run() { await 1; }", errors: [{ messageId: "await" }] },
          { filename: "fixture.cjs", code: "async function run() { await 1; } module.exports = { run };", errors: [{ messageId: "await" }] },
        ],
      });`,
  },
};

const ENVIRONMENTS = [
  { ciValue: undefined, label: "local inference" },
  { ciValue: "true", label: "CI=true" },
] as const;

const TYPED_CASE_GLOBALS_CASES: readonly CapturedCase[] = [
  {
    caseHash: "typed-case-globals",
    code: "void parityTypedGlobal;\n",
    filename: "fixture.ts",
    globals: { parityTypedGlobal: "readonly" },
    hasCustomParser: false,
    kind: "invalid",
    options: [],
    rule: "no-undef",
  },
];

describe("oxlint-parity typed JavaScript replay", () => {
  it("does not apply case globals in the typed ESLint runner", async () => {
    const result = await runTypeAwareEslintGroup({
      cases: TYPED_CASE_GLOBALS_CASES,
      eslintRuleId: "no-undef",
      options: [],
      plugins: {},
    });

    expect(result.reportedHashes).toEqual(new Set(["typed-case-globals"]));
    expect(result.parseErrorHashes.size + result.configErrorHashes.size).toBe(
      0,
    );
  });
  it.each(ENVIRONMENTS)(
    "compares type-aware diagnostics for .js, .jsx, .mjs, .cjs, .mts, and .cts under $label",
    async ({ ciValue }) => {
      vi.stubEnv("CI", ciValue);
      onTestFinished(() => {
        vi.unstubAllEnvs();
      });

      const report = await runInProcessParity({
        filesByPlugin: TYPED_JS_FILES,
        rules: TYPED_JS_CONFIG,
      });

      expect(report.evaluation.shouldFail).toBe(false);
      expect(report.pluginCoverage).toEqual([
        { captured: 6, compared: 6, plugin: "typescript-eslint", skipped: 0 },
      ]);
      expect(report.ruleResults).toEqual([
        {
          comparedCount: 6,
          eslintRuleId: "@typescript-eslint/await-thenable",
          findings: [],
          matchingOptionComparedCount: 6,
          oxlintRuleId: TYPED_JS_RULE,
          plugin: "typescript-eslint",
          skippedCount: 0,
          unsupportedOptionGroups: [],
          unsupportedScopeSkips: [],
        },
      ]);
    },
  );
});
