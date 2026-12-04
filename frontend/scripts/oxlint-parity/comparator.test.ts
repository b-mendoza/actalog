import { describe, expect, it } from "vitest";

import { evaluateParityResults } from "./comparator.ts";

const PINNED_COUNT_TEN = 10;
const CAPTURED_COUNT_NINE = 9;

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
          eslint: 2,
        },
      },
      pluginCoverage: [
        {
          captured: 2,
          compared: 2,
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
});
