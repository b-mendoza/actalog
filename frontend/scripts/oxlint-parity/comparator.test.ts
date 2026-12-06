import { describe, expect, it } from "vitest";

import { evaluateParityResults } from "./comparator.ts";

const PINNED_COUNT_TEN = 10;
const PINNED_COUNT_ELEVEN = 11;
const PINNED_COUNT_TWO = 2;
const CAPTURED_COUNT_NINE = 9;
const MATCHED_OPTION_COUNT_FOUR = 4;

describe("parity comparator and accepted differences", () => {
  it("excludes accepted difference hashes from counted failures and flags stale entries", () => {
    const evaluation = evaluateParityResults({
      acceptedDifferences: {
        entries: [
          {
            caseHash: "hash-accepted-miss",
            reason: "Proven harness artifact",
            rule: "no-var",
          },
          {
            caseHash: "hash-stale-entry",
            reason: "No longer reproduces",
            rule: "no-var",
          },
        ],
        pinnedCounts: {
          eslint: PINNED_COUNT_TWO,
        },
      },
      pluginCoverage: [
        {
          captured: PINNED_COUNT_TWO,
          compared: PINNED_COUNT_TWO,
          failures: 0,
          plugin: "eslint",
          skipped: 0,
        },
      ],
      ruleResults: [
        {
          agreeCount: 0,
          captureFailures: 0,
          eslintRuleId: "no-var",
          findings: [
            {
              caseHash: "hash-accepted-miss",
              code: "var x = 1;",
              kind: "miss",
              matchesConfigOptions: true,
              options: [],
              rule: "no-var",
            },
            {
              caseHash: "hash-informational-fp",
              code: "const x = 1;",
              kind: "false-positive",
              matchesConfigOptions: false,
              options: [{ someOtherOpt: true }],
              rule: "no-var",
            },
          ],
          matchingOptionComparedCount: 1,
          nativeOnly: false,
          oxlintRuleId: "no-var",
          plugin: "eslint",
          skippedCount: 0,
          unsupportedOptionGroups: [],
        },
      ],
    });

    expect(evaluation.shouldFail).toBe(false);
    expect(evaluation.countedMissCount).toBe(0);
    expect(evaluation.countedFalsePositiveCount).toBe(0);
    expect(evaluation.acceptedCount).toBe(1);
    expect(evaluation.informationalCount).toBe(1);
    expect(evaluation.staleEntries).toEqual([
      {
        caseHash: "hash-stale-entry",
        reason: "No longer reproduces",
        rule: "no-var",
      },
    ]);
  });

  it("fails when an unaccepted matching-option finding exists or a pinned count drops", () => {
    const evaluation = evaluateParityResults({
      acceptedDifferences: {
        entries: [],
        pinnedCounts: {
          eslint: PINNED_COUNT_TEN,
        },
      },
      pluginCoverage: [
        {
          captured: CAPTURED_COUNT_NINE,
          compared: CAPTURED_COUNT_NINE,
          failures: 0,
          plugin: "eslint",
          skipped: 0,
        },
      ],
      ruleResults: [
        {
          agreeCount: 0,
          captureFailures: 0,
          eslintRuleId: "no-var",
          findings: [
            {
              caseHash: "hash-real-miss",
              code: "var x = 1;",
              kind: "miss",
              matchesConfigOptions: true,
              options: [],
              rule: "no-var",
            },
          ],
          matchingOptionComparedCount: 1,
          nativeOnly: false,
          oxlintRuleId: "no-var",
          plugin: "eslint",
          skippedCount: 0,
          unsupportedOptionGroups: [],
        },
      ],
    });

    expect(evaluation.shouldFail).toBe(true);
    expect(evaluation.countedMissCount).toBe(1);
    expect(evaluation.pinnedCountDrops).toEqual([
      {
        actual: CAPTURED_COUNT_NINE,
        expected: PINNED_COUNT_TEN,
        plugin: "eslint",
      },
    ]);
  });

  it("fails a full run with actual 0 when a pinned plugin has no coverage row", () => {
    const evaluation = evaluateParityResults({
      acceptedDifferences: {
        entries: [],
        pinnedCounts: {
          eslint: PINNED_COUNT_TWO,
          "react-hooks": PINNED_COUNT_ELEVEN,
        },
      },
      pluginCoverage: [
        {
          captured: PINNED_COUNT_TWO,
          compared: PINNED_COUNT_TWO,
          failures: 0,
          plugin: "eslint",
          skipped: 0,
        },
      ],
      ruleResults: [],
    });

    expect(evaluation.shouldFail).toBe(true);
    expect(evaluation.pinnedCountDrops).toEqual([
      {
        actual: 0,
        expected: PINNED_COUNT_ELEVEN,
        plugin: "react-hooks",
      },
    ]);
  });

  it("enforces only the requested plugin pin and treats a missing row as actual 0", () => {
    const missingRequestedPlugin = evaluateParityResults({
      acceptedDifferences: {
        entries: [],
        pinnedCounts: {
          eslint: PINNED_COUNT_TWO,
          "react-hooks": PINNED_COUNT_ELEVEN,
        },
      },
      pluginCoverage: [],
      pluginFilter: "react-hooks",
      ruleResults: [],
    });

    expect(missingRequestedPlugin.shouldFail).toBe(true);
    expect(missingRequestedPlugin.pinnedCountDrops).toEqual([
      {
        actual: 0,
        expected: PINNED_COUNT_ELEVEN,
        plugin: "react-hooks",
      },
    ]);

    const unrelatedPluginFilter = evaluateParityResults({
      acceptedDifferences: {
        entries: [],
        pinnedCounts: {
          eslint: PINNED_COUNT_TWO,
          "react-hooks": PINNED_COUNT_ELEVEN,
        },
      },
      pluginCoverage: [
        {
          captured: PINNED_COUNT_TWO,
          compared: PINNED_COUNT_TWO,
          failures: 0,
          plugin: "eslint",
          skipped: 0,
        },
      ],
      pluginFilter: "eslint",
      ruleResults: [],
    });

    expect(unrelatedPluginFilter.shouldFail).toBe(false);
    expect(unrelatedPluginFilter.pinnedCountDrops).toEqual([]);
  });

  it("applies no whole-plugin pins when a rule filter is present, even with a plugin filter", () => {
    const ruleOnly = evaluateParityResults({
      acceptedDifferences: {
        entries: [],
        pinnedCounts: {
          eslint: PINNED_COUNT_TWO,
          "react-hooks": PINNED_COUNT_ELEVEN,
        },
      },
      pluginCoverage: [
        {
          captured: 1,
          compared: 1,
          failures: 0,
          plugin: "eslint",
          skipped: 0,
        },
      ],
      ruleFilter: "no-var",
      ruleResults: [],
    });

    expect(ruleOnly.shouldFail).toBe(false);
    expect(ruleOnly.pinnedCountDrops).toEqual([]);

    const pluginAndRule = evaluateParityResults({
      acceptedDifferences: {
        entries: [],
        pinnedCounts: {
          "react-hooks": PINNED_COUNT_ELEVEN,
        },
      },
      pluginCoverage: [],
      pluginFilter: "react-hooks",
      ruleFilter: "react/rules-of-hooks",
      ruleResults: [],
    });

    expect(pluginAndRule.shouldFail).toBe(false);
    expect(pluginAndRule.pinnedCountDrops).toEqual([]);
  });

  it("reports comparable rules with zero matching-option coverage without failing or counting native-only rules", () => {
    const evaluation = evaluateParityResults({
      acceptedDifferences: {
        entries: [],
        pinnedCounts: {},
      },
      pluginCoverage: [],
      ruleResults: [
        {
          agreeCount: MATCHED_OPTION_COUNT_FOUR,
          captureFailures: 0,
          eslintRuleId: "jsx-a11y-x/anchor-has-content",
          findings: [],
          matchingOptionComparedCount: MATCHED_OPTION_COUNT_FOUR,
          nativeOnly: false,
          oxlintRuleId: "jsx-a11y/anchor-has-content",
          plugin: "jsx-a11y-x",
          skippedCount: 0,
          unsupportedOptionGroups: [],
        },
        {
          agreeCount: PINNED_COUNT_TWO,
          captureFailures: 0,
          eslintRuleId: "eqeqeq",
          findings: [],
          matchingOptionComparedCount: 0,
          nativeOnly: false,
          oxlintRuleId: "eqeqeq",
          plugin: "eslint",
          skippedCount: 0,
          unsupportedOptionGroups: [],
        },
        {
          agreeCount: 0,
          captureFailures: 0,
          eslintRuleId: "no-var",
          findings: [],
          matchingOptionComparedCount: 0,
          nativeOnly: false,
          notComparedReason: "no upstream RuleTester file found",
          oxlintRuleId: "no-var",
          plugin: "eslint",
          skippedCount: 0,
          unsupportedOptionGroups: [],
        },
        {
          agreeCount: 0,
          captureFailures: 0,
          eslintRuleId: null,
          findings: [],
          matchingOptionComparedCount: 0,
          nativeOnly: true,
          notComparedReason: "native-only, not comparable",
          oxlintRuleId: "react/jsx-filename-extension",
          plugin: "native-only",
          skippedCount: 0,
          unsupportedOptionGroups: [],
        },
      ],
    });

    expect(evaluation.shouldFail).toBe(false);
    expect(evaluation.zeroMatchingOptionCoverageRules).toEqual([
      "eqeqeq",
      "no-var",
    ]);
  });
});
