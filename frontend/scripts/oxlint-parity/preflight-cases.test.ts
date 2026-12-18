import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it, onTestFinished, vi } from "vitest";

import { PLUGIN_ADAPTERS } from "./adapters.ts";
import { runEslintOnCase } from "./eslint-runner.ts";
import { parseEnabledNativeRules } from "./oxlint-config.ts";
import { createTemporaryDirectory } from "./parity-test-helpers.ts";
import { selectReplayCases } from "./preflight-cases.ts";
import { captureFromFiles } from "./recorder.ts";
import type { CapturedCase } from "./types.ts";

// The edition-preflight and global-return tests run real capture workers as child processes.
const PARITY_TEST_TIMEOUT_MS = 30_000;
vi.setConfig({ testTimeout: PARITY_TEST_TIMEOUT_MS });

const ES2015 = 2015;
const ES2017 = 2017;
const ES2018 = 2018;
const ES2020 = 2020;

const REACT_HOOKS_MAPPING_ENTRIES = [
  ["exhaustive-deps", "ESLintRuleExhaustiveDeps-test.js"],
  ["immutability", "ReactCompilerRuleTypescript-test.ts"],
  ["rules-of-hooks", "ESLintRulesOfHooks-test.js"],
] as const;

const ANCHOR_RULE_ID = "jsx-a11y/anchor-has-content";
const ANCHOR_OPTIONS: CapturedCase["options"] = [
  { components: ["Link", "Tab"] },
];
const ANCHOR_CONFIG = {
  rules: { [ANCHOR_RULE_ID]: ["error", ...ANCHOR_OPTIONS] },
};
const UPSTREAM_ANCHOR_CASE: CapturedCase = {
  caseHash: "upstream-anchor-case",
  code: "<a>Text</a>;",
  hasCustomParser: false,
  jsx: true,
  kind: "valid",
  options: [],
  rule: ANCHOR_RULE_ID,
};
const EXPECTED_ANCHOR_CASES = [
  [ANCHOR_RULE_ID, "valid", "<a>Text</a>;", true, []],
  [ANCHOR_RULE_ID, "invalid", "<Link />", true, ANCHOR_OPTIONS],
  [ANCHOR_RULE_ID, "valid", "<Link>Content</Link>", true, ANCHOR_OPTIONS],
  [ANCHOR_RULE_ID, "invalid", "<Tab />", true, ANCHOR_OPTIONS],
  [ANCHOR_RULE_ID, "valid", "<Tab>Content</Tab>", true, ANCHOR_OPTIONS],
];

const NO_REDECLARE_CONFIG = { rules: { "no-redeclare": "error" } };
const NO_REDECLARE_EDITION_SOURCE = `
const { RuleTester } = require("eslint");
const options = [{ builtinGlobals: true }];
const tester = new RuleTester({ languageOptions: { sourceType: "script" } });
tester.run("no-redeclare", {}, {
  valid: [
    { code: "var control = foo", options, languageOptions: { ecmaVersion: "latest" } },
    { code: "var control = foo", options, languageOptions: { ecmaVersion: 6 } },
    { code: "var oldOnly = foo", options, languageOptions: { ecmaVersion: 6 } },
    { code: "var modernSyntax = 1n", options, languageOptions: { ecmaVersion: 2018 } },
  ],
  invalid: [
    { code: "var a = 1n; var a = 2n;", languageOptions: { ecmaVersion: 2018 }, errors: [{ messageId: "redeclared" }] },
    { code: "var a = 1n; var a = 2n;", languageOptions: { ecmaVersion: 2018, parserOptions: { ecmaVersion: 2020 } }, errors: [{ messageId: "redeclared" }] },
    { code: "var b = 1n; var b = 2n;", languageOptions: { parserOptions: { ecmaVersion: 2018 } }, errors: [{ messageId: "redeclared" }] },
  ],
});
RuleTester.setDefaultConfig({ languageOptions: { ecmaVersion: 2017 } });
const inheritedTester = new RuleTester({ languageOptions: { sourceType: "script" } });
RuleTester.resetDefaultConfig();
inheritedTester.run("no-redeclare", {}, {
  valid: [{ code: "var globalThis = foo", options }],
  invalid: [],
});
`;
const EXPECTED_EDITION_RAW = [
  ["var control = foo", undefined, undefined],
  ["var control = foo", ES2015, undefined],
  ["var oldOnly = foo", ES2015, undefined],
  ["var modernSyntax = 1n", ES2018, undefined],
  ["var a = 1n; var a = 2n;", ES2018, undefined],
  ["var a = 1n; var a = 2n;", ES2018, ES2020],
  ["var b = 1n; var b = 2n;", undefined, ES2018],
  ["var globalThis = foo", ES2017, undefined],
];
const EXPECTED_EDITION_SELECTED = [
  ["var control = foo", undefined, undefined],
  ["var oldOnly = foo", undefined, undefined],
  ["var a = 1n; var a = 2n;", undefined, undefined],
];

const NO_IMPLICIT_GLOBALS_CONFIG = {
  rules: { "no-implicit-globals": "error" },
};
const GLOBAL_RETURN_RULE_SOURCE =
  'const { RuleTester } = require("eslint"); new RuleTester({ languageOptions: { sourceType: "script", parserOptions: { ecmaFeatures: { globalReturn: true } } } }).run("no-implicit-globals", {}, { valid: ["var foo = 1;"], invalid: [{ code: "var foo = 1;", languageOptions: { parserOptions: { ecmaFeatures: { globalReturn: false } } }, errors: [{ message: "var" }] }] });';
const EXPECTED_GLOBAL_RETURN_CAPTURED = [
  ["valid", true],
  ["invalid", false],
];
const EXPECTED_GLOBAL_RETURN_SELECTED = [["invalid", false]];

const editionsOf = (cases: readonly CapturedCase[]) =>
  cases.map(({ code, ecmaVersion, parserEcmaVersion }) => [
    code,
    ecmaVersion,
    parserEcmaVersion,
  ]);
const globalReturnOf = (cases: readonly CapturedCase[]) =>
  cases.map(({ globalReturn, kind }) => [kind, globalReturn]);

describe("oxlint-parity discovery and preflight", () => {
  it("discovers the three React Hooks suites and rejects unknown rules", async () => {
    const reactHooksAdapter = PLUGIN_ADAPTERS.find(
      (adapter) => adapter.id === "react-hooks",
    );
    expect.assert(reactHooksAdapter != null);

    const fixtureRoot = await createTemporaryDirectory(
      "oxlint-parity-react-hooks-",
      onTestFinished,
    );
    const reactHooksRoot = path.join(
      fixtureRoot,
      "packages/eslint-plugin-react-hooks/__tests__",
    );
    await mkdir(reactHooksRoot, { recursive: true });
    await Promise.all(
      REACT_HOOKS_MAPPING_ENTRIES.map(async ([, file]) =>
        writeFile(path.join(reactHooksRoot, file), ""),
      ),
    );

    expect([
      ...REACT_HOOKS_MAPPING_ENTRIES.map(([rule]) =>
        reactHooksAdapter.findTestFiles(fixtureRoot, rule),
      ),
      reactHooksAdapter.findTestFiles(fixtureRoot, "unknown-rule"),
    ]).toEqual([
      ...REACT_HOOKS_MAPPING_ENTRIES.map(([, file]) => [
        path.join(reactHooksRoot, file),
      ]),
      [],
    ]);
  });

  it("adds an empty and a nonempty anchor for each configured component", () => {
    const [anchorRule] = parseEnabledNativeRules(ANCHOR_CONFIG);
    expect.assert(anchorRule != null);

    const selected = selectReplayCases(
      anchorRule,
      [UPSTREAM_ANCHOR_CASE],
      false,
    );

    expect(
      selected.map(({ code, jsx, kind, options, rule }) => [
        rule,
        kind,
        code,
        jsx,
        options,
      ]),
    ).toEqual(EXPECTED_ANCHOR_CASES);
    expect(selected.map(({ caseHash }) => caseHash)).toEqual([
      UPSTREAM_ANCHOR_CASE.caseHash,
      "6fa1fa4c3953799a",
      "987481b1b866c391",
      "12c5525f3a3f9768",
      "87cbbfe8c936c9a0",
    ]);
  });

  it("keeps only edition-stable winners after parser overrides", async () => {
    const [noRedeclareRule] = parseEnabledNativeRules(NO_REDECLARE_CONFIG);
    expect.assert(noRedeclareRule != null);

    const sourceRoot = await createTemporaryDirectory(
      "oxlint-parity-edition-preflight-",
      onTestFinished,
    );
    const ruleFile = path.join(sourceRoot, "tests/lib/rules/no-redeclare.cjs");
    await mkdir(path.dirname(ruleFile), { recursive: true });
    await writeFile(ruleFile, NO_REDECLARE_EDITION_SOURCE, "utf-8");

    const captured = await captureFromFiles({
      adapter: "eslint",
      files: [{ filePath: ruleFile, ruleName: "no-redeclare" }],
      sourceRoot,
    });
    expect(editionsOf(captured)).toEqual(EXPECTED_EDITION_RAW);

    const selected = selectReplayCases(noRedeclareRule, captured, false);
    expect(editionsOf(selected)).toEqual(EXPECTED_EDITION_SELECTED);
  });

  it("honors global return in isolation but pairs only the false override", async () => {
    const [noImplicitGlobalsRule] = parseEnabledNativeRules(
      NO_IMPLICIT_GLOBALS_CONFIG,
    );
    expect.assert(noImplicitGlobalsRule != null);

    const sourceRoot = await createTemporaryDirectory(
      "oxlint-parity-global-return-",
      onTestFinished,
    );
    const ruleFile = path.join(
      sourceRoot,
      "tests/lib/rules/no-implicit-globals.cjs",
    );
    await mkdir(path.dirname(ruleFile), { recursive: true });
    await writeFile(ruleFile, GLOBAL_RETURN_RULE_SOURCE, "utf-8");

    const captured = await captureFromFiles({
      adapter: "eslint",
      files: [{ filePath: ruleFile, ruleName: "no-implicit-globals" }],
      sourceRoot,
    });
    expect(globalReturnOf(captured)).toEqual(EXPECTED_GLOBAL_RETURN_CAPTURED);

    const [trueCase] = captured;
    expect.assert(trueCase != null);
    expect(
      runEslintOnCase({
        eslintRuleId: "no-implicit-globals",
        testCase: trueCase,
      }),
    ).toBe("clean");

    const selected = selectReplayCases(noImplicitGlobalsRule, captured, false);
    expect(globalReturnOf(selected)).toEqual(EXPECTED_GLOBAL_RETURN_SELECTED);

    const [falseCase] = selected;
    expect.assert(falseCase != null);
    expect(
      runEslintOnCase({
        eslintRuleId: "no-implicit-globals",
        testCase: falseCase,
      }),
    ).toBe("report");
  });
});
