import { describe, expect, it, onTestFinished, vi } from "vitest";

import { runTypeAwareEslintGroup } from "./eslint-type-aware.ts";
import {
  clean,
  observeReplay,
  runInProcessParity,
} from "./parity-test-helpers.ts";
import type { CapturedCase, NonEmptyCapturedCases } from "./types.ts";

// This test runs both type-aware linters as child processes.
const TYPE_AWARE_TIMEOUT_MS = 30_000;
vi.setConfig({ testTimeout: TYPE_AWARE_TIMEOUT_MS });

const TYPED_JS_RULE = "typescript/await-thenable";
const TYPED_JS_CONFIG = { [TYPED_JS_RULE]: "error" };
const EXPECTED_TYPED_FILENAMES = [
  "fixture.mts",
  "fixture.cts",
  "fixture.js",
  "fixture.jsx",
  "fixture.mjs",
  "fixture.cjs",
];
const filenamesOf = (cases: readonly CapturedCase[]) =>
  cases.map((item) => item.filename);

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

const TYPED_CASE_GLOBALS_CASES: NonEmptyCapturedCases = [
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
    const verdicts = await runTypeAwareEslintGroup({
      cases: TYPED_CASE_GLOBALS_CASES,
      eslintRuleId: "no-undef",
      plugins: {},
    });
    expect(verdicts).toEqual(["report"]);
  });

  it.each(ENVIRONMENTS)(
    "compares type-aware diagnostics for .js, .jsx, .mjs, .cjs, .mts, and .cts under $label",
    async ({ ciValue }) => {
      vi.stubEnv("CI", ciValue);
      onTestFinished(() => {
        vi.unstubAllEnvs();
      });

      const read = observeReplay();
      const report = await runInProcessParity({
        filesByPlugin: TYPED_JS_FILES,
        rules: TYPED_JS_CONFIG,
      });

      const observed = read();
      expect(report).toEqual(clean(0));
      expect(observed.raw).toHaveLength(EXPECTED_TYPED_FILENAMES.length);
      expect(observed.groups.map((group) => filenamesOf(group))).toEqual([
        EXPECTED_TYPED_FILENAMES,
      ]);
      expect(observed.outcomes).toEqual([
        EXPECTED_TYPED_FILENAMES.map(() => ({ verdict: "report" })),
      ]);
      expect(filenamesOf(observed.compared)).toEqual(EXPECTED_TYPED_FILENAMES);
    },
  );
});
