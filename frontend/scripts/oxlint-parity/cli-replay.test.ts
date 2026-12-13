import { describe, expect, it, onTestFinished, vi } from "vitest";

import { formatParityOutput } from "./comparator.ts";
import {
  createOxlintLauncher,
  runInProcessParity,
} from "./parity-test-helpers.ts";
import type { AcceptedDifferences } from "./types.ts";

// These tests run real capture workers and linters as child processes.
const PARITY_TEST_TIMEOUT_MS = 30_000;
vi.setConfig({ testTimeout: PARITY_TEST_TIMEOUT_MS });
const EDITION_RAW_COUNT = 6;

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
    "tests/lib/rules/no-var.js": `
      const { RuleTester } = require("eslint");
      new RuleTester().run("no-var", {}, {
        valid: [
          { code: "const ok = 1;", languageOptions: { parser: { parse() { return {}; } } } },
          { code: "const ok = 1;", languageOptions: { ecmaVersion: 2015 } },
        ],
        invalid: [],
      });`,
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
    "tests/lib/rules/no-redeclare.js": `
      const { RuleTester } = require("eslint");
      const tester = new RuleTester({ languageOptions: { sourceType: "script" } });
      tester.run("no-redeclare", {}, {
        valid: [],
        invalid: [
          { code: "var a = 1n; var a = 2n;", languageOptions: { ecmaVersion: 2018 }, errors: [{ messageId: "redeclared" }] },
          { code: "var a = 1n; var a = 2n;", languageOptions: { ecmaVersion: 2018, parserOptions: { ecmaVersion: 2020 } }, errors: [{ messageId: "redeclared" }] },
        ],
      });`,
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
      tester.run("no-redeclare", {}, {
        valid: [
          { code: "var globalThis = foo", options: [{ builtinGlobals: true }] },
        ],
        invalid: [],
      });`,
  },
};
const MAX_DEPTH_LOSSY_OPTIONS_FILES = {
  eslint: {
    "tests/lib/rules/max-depth.js": `
      const { RuleTester } = require("eslint");
      const cyclic = {};
      cyclic.self = cyclic;
      new RuleTester().run("max-depth", {}, {
        valid: [
          { code: "if (a) { if (b) {} }", options: [Infinity] },
          { code: "if (a) {}", options: [cyclic] },
          { code: "if (a) {}", options: [1] },
        ],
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
const EXPECTED_STALE_ENTRIES = [
  {
    caseHash: "old-no-var",
    reason: "Accepted no-var difference",
    rule: "no-var",
  },
  {
    caseHash: "old-no-var-2",
    reason: "Accepted no-var difference",
    rule: "no-var",
  },
  {
    caseHash: "old-no-redeclare",
    reason: "Accepted no-redeclare difference",
    rule: "no-redeclare",
  },
  {
    caseHash: "old-await-thenable",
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
    const report = await runInProcessParity({
      acceptedDifferences: {
        entries: [],
        pinnedCounts: { eslint: EDITION_RAW_COUNT },
      },
      filesByPlugin: NO_REDECLARE_FILES,
      rules: { "no-redeclare": ["error", { builtinGlobals: true }] },
    });

    expect(report.evaluation.shouldFail).toBe(false);
    expect(report.pluginCoverage).toEqual([
      { captured: 6, compared: 2, plugin: "eslint", skipped: 3 },
    ]);
    expect(report.ruleResults).toEqual([
      {
        comparedCount: 2,
        eslintRuleId: "no-redeclare",
        findings: [],
        matchingOptionComparedCount: 2,
        oxlintRuleId: "no-redeclare",
        plugin: "eslint",
        skippedCount: 3,
        unsupportedOptionGroups: [],
        unsupportedScopeSkips: [
          {
            caseCount: 1,
            reason: "ESLint verdict differs from latest under ecmaVersion 2015",
            rule: "no-redeclare",
            scope: "ecmaVersion",
          },
          {
            caseCount: 1,
            reason: "ESLint verdict differs from latest under ecmaVersion 2017",
            rule: "no-redeclare",
            scope: "ecmaVersion",
          },
          {
            caseCount: 1,
            reason: "ESLint verdict differs from latest under ecmaVersion 2018",
            rule: "no-redeclare",
            scope: "ecmaVersion",
          },
        ],
      },
    ]);
  });

  it("compares a language-2018 / parser-2020 BigInt case even when an unparseable language-2018 twin precedes it", async () => {
    const report = await runInProcessParity({
      filesByPlugin: NO_REDECLARE_PARSER_EDITION_FILES,
      rules: { "no-redeclare": "error" },
    });

    expect(report.evaluation.shouldFail).toBe(false);
    expect(report.pluginCoverage).toEqual([
      { captured: 2, compared: 1, plugin: "eslint", skipped: 1 },
    ]);
    expect(report.ruleResults[0]).toMatchObject({
      comparedCount: 1,
      findings: [],
      matchingOptionComparedCount: 1,
      skippedCount: 1,
      unsupportedScopeSkips: [
        {
          caseCount: 1,
          reason: "ESLint verdict differs from latest under ecmaVersion 2018",
          rule: "no-redeclare",
          scope: "ecmaVersion",
        },
      ],
    });
  });

  it("clears parserEcmaVersion on latest replay so a parser-2018 BigInt case reports one edition skip", async () => {
    const report = await runInProcessParity({
      filesByPlugin: NO_REDECLARE_PARSER_ONLY_2018_FILES,
      rules: { "no-redeclare": "error" },
    });

    expect(report.evaluation.shouldFail).toBe(false);
    expect(report.pluginCoverage).toEqual([
      { captured: 1, compared: 0, plugin: "eslint", skipped: 1 },
    ]);
    expect(report.ruleResults[0]).toMatchObject({
      comparedCount: 0,
      skippedCount: 1,
      unsupportedScopeSkips: [
        {
          caseCount: 1,
          reason:
            "ESLint verdict differs from latest under ecmaVersion latest (parser 2018)",
          rule: "no-redeclare",
          scope: "ecmaVersion",
        },
      ],
    });
  });

  it("reports an edition skip instead of a generic verdict mismatch when RuleTester inherits an ES2017 default", async () => {
    const report = await runInProcessParity({
      filesByPlugin: NO_REDECLARE_DEFAULT_CONFIG_FILES,
      rules: { "no-redeclare": ["error", { builtinGlobals: true }] },
    });

    expect(report.evaluation.shouldFail).toBe(false);
    expect(report.ruleResults[0]).toMatchObject({
      comparedCount: 0,
      findings: [],
      skippedCount: 1,
      unsupportedScopeSkips: [
        {
          caseCount: 1,
          reason: "ESLint verdict differs from latest under ecmaVersion 2017",
          rule: "no-redeclare",
          scope: "ecmaVersion",
        },
      ],
    });
  });

  it("rejects lossy and unserializable options with a distinct scope skip while comparing the finite control", async () => {
    const report = await runInProcessParity({
      filesByPlugin: MAX_DEPTH_LOSSY_OPTIONS_FILES,
      rules: { "max-depth": ["error", 1] },
    });

    expect(report.evaluation.shouldFail).toBe(false);
    expect(report.pluginCoverage).toEqual([
      { captured: 1, compared: 1, plugin: "eslint", skipped: 0 },
    ]);
    expect(report.ruleResults[0]).toMatchObject({
      comparedCount: 1,
      findings: [],
      matchingOptionComparedCount: 1,
      skippedCount: 0,
      unsupportedScopeSkips: [
        {
          caseCount: 2,
          reason:
            "RuleTester case options cannot be represented losslessly in JSON",
          rule: "max-depth",
          scope: "unsupportedOptions",
        },
      ],
    });
  });

  it("reports stale accepted-difference entries without failing", async () => {
    const report = await runInProcessParity({
      acceptedDifferences: { entries: STALE_GROUPS, pinnedCounts: {} },
      filesByPlugin: VALID_NO_VAR_FILES,
      rules: { ...NO_VAR_CONFIG, "no-redeclare": "error" },
    });

    expect(report.evaluation.shouldFail).toBe(false);
    expect(report.evaluation.staleEntries).toEqual(EXPECTED_STALE_ENTRIES);
    const output = formatParityOutput(report.evaluation);
    expect(output).toContain(
      `Stale accepted-difference entries: ${String(EXPECTED_STALE_ENTRIES.length)}`,
    );
    expect(
      output.split("\n").filter((line) => line.includes("STALE ENTRY:")),
    ).toEqual(
      EXPECTED_STALE_ENTRIES.map(
        ({ rule, caseHash, reason }) =>
          `  STALE ENTRY: ${rule} [${caseHash}] ${reason}`,
      ),
    );
  });

  it("prefers a non-custom edition twin over an earlier custom-parser case at final hash dedup", async () => {
    const report = await runInProcessParity({
      filesByPlugin: FINAL_DEDUP_CUSTOM_PARSER_FILES,
      rules: NO_VAR_CONFIG,
    });

    expect(report.evaluation.shouldFail).toBe(false);
    expect(report.pluginCoverage).toEqual([
      { captured: 2, compared: 1, plugin: "eslint", skipped: 0 },
    ]);
    expect(report.ruleResults).toEqual([
      {
        comparedCount: 1,
        eslintRuleId: "no-var",
        findings: [],
        matchingOptionComparedCount: 1,
        oxlintRuleId: "no-var",
        plugin: "eslint",
        skippedCount: 0,
        unsupportedOptionGroups: [],
        unsupportedScopeSkips: [],
      },
    ]);
  });

  it("skips cases where ESLint contradicts the RuleTester expectation instead of reporting findings", async () => {
    const report = await runInProcessParity({
      filesByPlugin: WRONG_EXPECTATION_NO_VAR_FILES,
      rules: NO_VAR_CONFIG,
    });

    expect(report.evaluation.shouldFail).toBe(false);
    expect(report.pluginCoverage).toEqual([
      { captured: 2, compared: 0, plugin: "eslint", skipped: 2 },
    ]);
    expect(report.ruleResults).toEqual([
      {
        comparedCount: 0,
        eslintRuleId: "no-var",
        findings: [],
        matchingOptionComparedCount: 0,
        oxlintRuleId: "no-var",
        plugin: "eslint",
        skippedCount: 2,
        unsupportedOptionGroups: [],
        unsupportedScopeSkips: [],
      },
    ]);
  });
});
