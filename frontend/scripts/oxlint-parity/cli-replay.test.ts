import { describe, expect, it, onTestFinished, vi } from "vitest";

import { loadEnabledNativeRules } from "./oxlint-config.ts";
import {
  clean,
  createOxlintLauncher,
  observeReplay,
  runInProcessParity,
} from "./parity-test-helpers.ts";
import type { AcceptedDifferences, CapturedCase } from "./types.ts";

// These tests run real capture workers and linters as child processes.
const PARITY_TEST_TIMEOUT_MS = 30_000;
vi.setConfig({ testTimeout: PARITY_TEST_TIMEOUT_MS });

const EXPECTED_PAIR_COUNT = 2;
const EDITION_RAW_COUNT = 6;
const ES2017 = 2017;
const ES2018 = 2018;
const EXPECTED_FOCUSED_HASHES = [
  "e20eb90c3c0d0a60",
  "c6ed76fdce3ec061",
  "efe400aed4faff7a",
  "3b979e9b03c1b234",
];

const codesOf = (cases: readonly CapturedCase[]) =>
  cases.map((item) => item.code);
const editionsOf = (cases: readonly CapturedCase[]) =>
  cases.map(({ code, ecmaVersion, parserEcmaVersion }) => [
    code,
    ecmaVersion,
    parserEcmaVersion,
  ]);

const VALID_NO_VAR_FILES = {
  eslint: {
    "tests/lib/rules/no-var.js":
      'const { RuleTester } = require("eslint"); new RuleTester().run("no-var", {}, { valid: ["const ok = 1;"], invalid: [] });',
  },
};
const NO_VAR_CONFIG = { "no-var": "error" };
const WRONG_EXPECTATION_NO_VAR_FILES = {
  eslint: {
    "tests/lib/rules/no-var.js":
      'const { RuleTester } = require("eslint"); new RuleTester().run("no-var", {}, { valid: ["var unexpected = 1;"], invalid: [{ code: "const ok = 1;", errors: [{ messageId: "unexpectedVar" }] }] });',
  },
};
const FINAL_DEDUP_CUSTOM_PARSER_FILES = {
  eslint: {
    "tests/lib/rules/no-var.js":
      'const { RuleTester } = require("eslint"); new RuleTester().run("no-var", {}, { valid: [{ code: "const ok = 1;", languageOptions: { parser: { parse() { return {}; } } } }, { code: "const ok = 1;", languageOptions: { ecmaVersion: 2015 } }], invalid: [] });',
  },
};
const ORDER_CUSTOM_A_B_STANDARD_A_FILES = {
  eslint: {
    "tests/lib/rules/no-var.js":
      'const { RuleTester } = require("eslint"); new RuleTester().run("no-var", {}, { valid: [{ code: "const a = 1;", languageOptions: { parser: { parse() { return {}; } } } }, "const b = 1;", { code: "const a = 1;", languageOptions: { ecmaVersion: 2015 } }], invalid: [] });',
  },
};
const ORDER_FAILED_2018_A_B_LATEST_A_FILES = {
  eslint: {
    "tests/lib/rules/no-var.js":
      'const { RuleTester } = require("eslint"); new RuleTester().run("no-var", {}, { valid: [{ code: "const a = 1n;", languageOptions: { ecmaVersion: 2018 } }, "const b = 1;", "const a = 1n;"], invalid: [] });',
  },
};
const NO_REDECLARE_FILES = {
  eslint: {
    "tests/lib/rules/no-redeclare.js": `
      const { RuleTester } = require("eslint");
      const tester = new RuleTester({ languageOptions: { sourceType: "script" } });
      const options = [{ builtinGlobals: true }];
      tester.run("no-redeclare", {}, {
        valid: [
          { code: "var globalThis = foo", options, languageOptions: { ecmaVersion: 6 } },
          { code: "var globalThis = foo", options, languageOptions: { ecmaVersion: 2017 } },
          { code: "var control = foo", options, languageOptions: { ecmaVersion: "latest" } },
          { code: "var control = foo", options, languageOptions: { ecmaVersion: 6 } },
          { code: "var oldOnly = foo", options, languageOptions: { ecmaVersion: 6 } },
          { code: "var modernSyntax = 1n", options, languageOptions: { ecmaVersion: 2018 } },
        ],
        invalid: [],
      });`,
  },
};
const NO_REDECLARE_PARSER_EDITION_FILES = {
  eslint: {
    "tests/lib/rules/no-redeclare.js":
      'const { RuleTester } = require("eslint"); new RuleTester({ languageOptions: { sourceType: "script" } }).run("no-redeclare", {}, { valid: [], invalid: [{ code: "var a = 1n; var a = 2n;", languageOptions: { ecmaVersion: 2018 }, errors: [{ messageId: "redeclared" }] }, { code: "var a = 1n; var a = 2n;", languageOptions: { ecmaVersion: 2018, parserOptions: { ecmaVersion: 2020 } }, errors: [{ messageId: "redeclared" }] }] });',
  },
};
const NO_REDECLARE_PARSER_ONLY_2018_FILES = {
  eslint: {
    "tests/lib/rules/no-redeclare.js":
      'const { RuleTester } = require("eslint"); new RuleTester({ languageOptions: { sourceType: "script" } }).run("no-redeclare", {}, { valid: [], invalid: [{ code: "var a = 1n; var a = 2n;", languageOptions: { parserOptions: { ecmaVersion: 2018 } }, errors: [{ messageId: "redeclared" }] }] });',
  },
};
const NO_REDECLARE_DEFAULT_CONFIG_FILES = {
  eslint: {
    "tests/lib/rules/no-redeclare.js": `
      const { RuleTester } = require("eslint");
      RuleTester.setDefaultConfig({ languageOptions: { ecmaVersion: 2017 } });
      const tester = new RuleTester({ languageOptions: { sourceType: "script" } });
      RuleTester.resetDefaultConfig();
      tester.run("no-redeclare", {}, { valid: [{ code: "var globalThis = foo", options: [{ builtinGlobals: true }] }], invalid: [] });`,
  },
};
const MAX_DEPTH_LOSSY_OPTIONS_FILES = {
  eslint: {
    "tests/lib/rules/max-depth.js": `
      const { RuleTester } = require("eslint");
      const cyclic = {};
      cyclic.self = cyclic;
      new RuleTester().run("max-depth", {}, {
        valid: [{ code: "if (a) { if (b) {} }", options: [Infinity] }, { code: "if (a) {}", options: [cyclic] }, { code: "if (a) {}", options: [1] }],
        invalid: [],
      });`,
  },
};
const STALE_GROUPS: AcceptedDifferences["entries"] = [
  {
    caseHashes: ["old-no-var", "old-no-var-2"],
    reason: "Accepted no-var difference",
    rule: "no-var",
  },
  {
    caseHashes: ["old-no-redeclare"],
    reason: "Accepted no-redeclare difference",
    rule: "no-redeclare",
  },
  {
    caseHashes: ["old-await-thenable"],
    reason: "Accepted difference for another plugin",
    rule: "typescript/await-thenable",
  },
];
const FAILED_OXLINT_PROCESSES = [
  { command: "exit 2", detail: "exit code 2" },
  { command: "kill -TERM $$", detail: "SIGTERM" },
] as const;

describe("oxlint-parity replay behavior", () => {
  it.each(FAILED_OXLINT_PROCESSES)(
    "aborts when Oxlint returns diagnostics followed by $detail",
    async ({ command, detail }) => {
      const oxlintBin = await createOxlintLauncher(
        `#!/bin/sh\necho '{"diagnostics":[]}'\necho 'fatal: simulated oxlint runner failure' >&2\n${command}\n`,
        onTestFinished,
      );

      const runPromise = runInProcessParity({
        filesByPlugin: VALID_NO_VAR_FILES,
        oxlintBin,
        rules: NO_VAR_CONFIG,
      });

      await expect(runPromise).rejects.toThrow(
        "Oxlint runner failed for no-var",
      );
      await expect(runPromise).rejects.toThrow(detail);
      await expect(runPromise).rejects.toThrow(
        "fatal: simulated oxlint runner failure",
      );
    },
  );

  it("skips only cases whose verdict depends on the edition before deduplication", async () => {
    const read = observeReplay();
    const report = await runInProcessParity({
      acceptedDifferences: {
        entries: [],
        pinnedCounts: { eslint: EDITION_RAW_COUNT },
      },
      filesByPlugin: NO_REDECLARE_FILES,
      rules: { "no-redeclare": ["error", { builtinGlobals: true }] },
    });

    const observed = read();
    expect(report).toEqual(clean(0));
    expect(observed.raw).toHaveLength(EDITION_RAW_COUNT);
    expect(observed.groups.map((group) => editionsOf(group))).toEqual([
      [
        ["var control = foo", undefined, undefined],
        ["var oldOnly = foo", undefined, undefined],
      ],
    ]);
    expect(codesOf(observed.compared)).toEqual([
      "var control = foo",
      "var oldOnly = foo",
    ]);
  });

  it("compares a language-2018 / parser-2020 BigInt case even when an unparseable language-2018 twin precedes it", async () => {
    const read = observeReplay();
    const report = await runInProcessParity({
      filesByPlugin: NO_REDECLARE_PARSER_EDITION_FILES,
      rules: { "no-redeclare": "error" },
    });

    const observed = read();
    expect(report).toEqual(clean(0));
    expect(observed.raw).toHaveLength(EXPECTED_PAIR_COUNT);
    expect(observed.groups.map((group) => editionsOf(group))).toEqual([
      [["var a = 1n; var a = 2n;", undefined, undefined]],
    ]);
    expect(codesOf(observed.compared)).toEqual(["var a = 1n; var a = 2n;"]);
  });

  it("clears parserEcmaVersion on latest replay so a parser-2018 BigInt case is excluded", async () => {
    const read = observeReplay();
    const report = await runInProcessParity({
      filesByPlugin: NO_REDECLARE_PARSER_ONLY_2018_FILES,
      rules: { "no-redeclare": "error" },
    });

    const observed = read();
    expect(report).toEqual(clean(1));
    expect(editionsOf(observed.raw)).toEqual([
      ["var a = 1n; var a = 2n;", undefined, ES2018],
    ]);
    expect(observed.groups).toEqual([]);
    expect(observed.compared).toEqual([]);
  });

  it("excludes an ES2017 inherited-default case whose verdict differs from latest", async () => {
    const read = observeReplay();
    const report = await runInProcessParity({
      filesByPlugin: NO_REDECLARE_DEFAULT_CONFIG_FILES,
      rules: { "no-redeclare": ["error", { builtinGlobals: true }] },
    });

    const observed = read();
    expect(report).toEqual(clean(1));
    expect(editionsOf(observed.raw)).toEqual([
      ["var globalThis = foo", ES2017, undefined],
    ]);
    expect(observed.groups).toEqual([]);
    expect(observed.compared).toEqual([]);
  });

  it("excludes lossy and unserializable options while comparing the finite control", async () => {
    const read = observeReplay();
    const report = await runInProcessParity({
      filesByPlugin: MAX_DEPTH_LOSSY_OPTIONS_FILES,
      rules: { "max-depth": ["error", 1] },
    });

    const observed = read();
    expect(report).toEqual(clean(0));
    expect(observed.raw).toHaveLength(1);
    expect(observed.groups).toHaveLength(1);
    expect(
      observed.groups[0]?.map(({ code, options }) => [code, options]),
    ).toEqual([["if (a) {}", [1]]]);
    expect(
      observed.compared.map(({ code, options }) => [code, options]),
    ).toEqual([["if (a) {}", [1]]]);
  });

  it("reports stale accepted-difference entries in original order without failing", async () => {
    const report = await runInProcessParity({
      acceptedDifferences: { entries: STALE_GROUPS, pinnedCounts: {} },
      filesByPlugin: VALID_NO_VAR_FILES,
      rules: { ...NO_VAR_CONFIG, "no-redeclare": "error" },
    });

    expect(report).toEqual({
      shouldFail: false,
      text: [
        "Stale accepted-difference entries: 4",
        "  STALE ENTRY: no-var [old-no-var] Accepted no-var difference",
        "  STALE ENTRY: no-var [old-no-var-2] Accepted no-var difference",
        "  STALE ENTRY: no-redeclare [old-no-redeclare] Accepted no-redeclare difference",
        "  STALE ENTRY: typescript/await-thenable [old-await-thenable] Accepted difference for another plugin",
        "Rules with zero matching-option coverage: 1",
      ].join("\n"),
    });
  });

  it("prefers a non-custom edition twin over an earlier custom-parser case at final hash dedup", async () => {
    const read = observeReplay();
    const report = await runInProcessParity({
      filesByPlugin: FINAL_DEDUP_CUSTOM_PARSER_FILES,
      rules: NO_VAR_CONFIG,
    });

    const observed = read();
    expect(report).toEqual(clean(0));
    expect(observed.raw).toHaveLength(EXPECTED_PAIR_COUNT);
    expect(observed.groups.map((group) => editionsOf(group))).toEqual([
      [["const ok = 1;", undefined, undefined]],
    ]);
    expect(observed.groups[0]?.map((item) => item.hasCustomParser)).toEqual([
      false,
    ]);
    expect(
      observed.compared.map(({ code, hasCustomParser }) => [
        code,
        hasCustomParser,
      ]),
    ).toEqual([["const ok = 1;", false]]);
  });

  it("excludes cases where ESLint contradicts the RuleTester expectation", async () => {
    const read = observeReplay();
    const report = await runInProcessParity({
      filesByPlugin: WRONG_EXPECTATION_NO_VAR_FILES,
      rules: NO_VAR_CONFIG,
    });

    const observed = read();
    expect(report).toEqual(clean(1));
    expect(observed.raw).toHaveLength(EXPECTED_PAIR_COUNT);
    expect(observed.groups.map((group) => codesOf(group))).toEqual([
      ["var unexpected = 1;", "const ok = 1;"],
    ]);
    expect(observed.compared).toEqual([]);
  });

  it("keeps the custom parser hash slot when a later standard edition twin replaces it", async () => {
    const read = observeReplay();
    const report = await runInProcessParity({
      filesByPlugin: ORDER_CUSTOM_A_B_STANDARD_A_FILES,
      rules: NO_VAR_CONFIG,
    });

    const observed = read();
    expect(report).toEqual(clean(0));
    expect(observed.groups.map((group) => codesOf(group))).toEqual([
      ["const a = 1;", "const b = 1;"],
    ]);
    expect(observed.groups[0]?.map((item) => item.hasCustomParser)).toEqual([
      false,
      false,
    ]);
    expect(codesOf(observed.compared)).toEqual([
      "const a = 1;",
      "const b = 1;",
    ]);
  });

  it("does not reserve a hash slot for a failed 2018 edition probe before a later latest twin", async () => {
    const read = observeReplay();
    const report = await runInProcessParity({
      filesByPlugin: ORDER_FAILED_2018_A_B_LATEST_A_FILES,
      rules: NO_VAR_CONFIG,
    });

    const observed = read();
    expect(report).toEqual(clean(0));
    expect(observed.groups.map((group) => codesOf(group))).toEqual([
      ["const b = 1;", "const a = 1n;"],
    ]);
    expect(codesOf(observed.compared)).toEqual([
      "const b = 1;",
      "const a = 1n;",
    ]);
  });

  it("does not count focused anchor cases toward the pinned raw capture count", async () => {
    const anchorRule = loadEnabledNativeRules().find(
      (rule) => rule.oxlintRuleId === "jsx-a11y/anchor-has-content",
    );
    expect.assert(anchorRule != null);
    const anchorOptions = anchorRule.configuredOptions.values().next().value;
    expect.assert(anchorOptions != null);

    const read = observeReplay();
    const report = await runInProcessParity({
      acceptedDifferences: { entries: [], pinnedCounts: { "jsx-a11y-x": 1 } },
      rules: { "jsx-a11y/anchor-has-content": ["error", ...anchorOptions] },
    });

    const observed = read();
    expect(observed.raw).toEqual([]);
    expect(observed.compared.map((item) => item.caseHash)).toEqual(
      EXPECTED_FOCUSED_HASHES,
    );
    expect(report).toEqual({
      shouldFail: true,
      text: [
        "PINNED DROP: jsx-a11y-x captured 0 < pinned 1",
        "Stale accepted-difference entries: 0",
        "Rules with zero matching-option coverage: 0",
      ].join("\n"),
    });
  });
});
