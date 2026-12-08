import { describe, expect, it } from "vitest";

import { evaluateParityResults, formatParityOutput } from "./comparator.ts";
import type { AcceptedDifferences, ParityFinding } from "./types.ts";

const PIN_TEN = 10;
const PIN_ELEVEN = 11;
const PIN_TWO = 2;
const CAPTURED_NINE = 9;
const MATCHED_FOUR = 4;

const makeFinding = (
  overrides: Partial<ParityFinding> = {},
): ParityFinding => ({
  caseHash: "hash-1",
  code: "var x = 1;",
  kind: "miss",
  matchesConfigOptions: true,
  options: [],
  rule: "no-var",
  ...overrides,
});

const GATE_CASES = [
  {
    acceptedDifferences: { entries: [], pinnedCounts: {} },
    expectedAccepted: 0,
    expectedCountedHashes: ["hash-miss"],
    expectedDrops: [],
    expectedFail: true,
    findings: [makeFinding({ caseHash: "hash-miss", kind: "miss" })],
    label: "unaccepted matching-option miss fails",
    pluginCoverage: [],
  },
  {
    acceptedDifferences: { entries: [], pinnedCounts: {} },
    expectedAccepted: 0,
    expectedCountedHashes: ["hash-fp"],
    expectedDrops: [],
    expectedFail: true,
    findings: [
      makeFinding({
        caseHash: "hash-fp",
        code: "const x = 1;",
        kind: "false-positive",
      }),
    ],
    label: "unaccepted matching-option false positive fails",
    pluginCoverage: [],
  },
  {
    acceptedDifferences: { entries: [], pinnedCounts: {} },
    expectedAccepted: 0,
    expectedCountedHashes: [],
    expectedDrops: [],
    expectedFail: false,
    findings: [
      makeFinding({
        caseHash: "hash-non-matching",
        matchesConfigOptions: false,
        options: [{ someOtherOpt: true }],
      }),
    ],
    label: "non-matching option finding does not fail",
    pluginCoverage: [],
  },
  {
    acceptedDifferences: {
      entries: [
        {
          caseHashes: ["hash-approved"] as [string, ...string[]],
          reason: "Proven harness artifact",
          rule: "no-var",
        },
      ],
      pinnedCounts: {},
    },
    expectedAccepted: 1,
    expectedCountedHashes: [],
    expectedDrops: [],
    expectedFail: false,
    findings: [makeFinding({ caseHash: "hash-approved" })],
    label: "approved rule and hash pair passes",
    pluginCoverage: [],
  },
  {
    acceptedDifferences: {
      entries: [
        {
          caseHashes: ["shared-hash"] as [string, ...string[]],
          reason: "Approved only for eqeqeq",
          rule: "eqeqeq",
        },
      ],
      pinnedCounts: {},
    },
    expectedAccepted: 0,
    expectedCountedHashes: ["shared-hash"],
    expectedDrops: [],
    expectedFail: true,
    findings: [makeFinding({ caseHash: "shared-hash", rule: "no-var" })],
    label: "approval for another rule with the same hash still fails",
    pluginCoverage: [],
  },
  {
    acceptedDifferences: { entries: [], pinnedCounts: { eslint: PIN_TEN } },
    expectedAccepted: 0,
    expectedCountedHashes: [],
    expectedDrops: [
      { actual: CAPTURED_NINE, expected: PIN_TEN, plugin: "eslint" },
    ],
    expectedFail: true,
    findings: [],
    label: "capture count below pin fails",
    pluginCoverage: [{ captured: CAPTURED_NINE, plugin: "eslint" }],
  },
  {
    acceptedDifferences: { entries: [], pinnedCounts: { eslint: PIN_TWO } },
    expectedAccepted: 0,
    expectedCountedHashes: [],
    expectedDrops: [],
    expectedFail: false,
    findings: [],
    label: "capture count matching pin passes",
    pluginCoverage: [{ captured: PIN_TWO, plugin: "eslint" }],
  },
  {
    acceptedDifferences: {
      entries: [],
      pinnedCounts: { eslint: PIN_TWO, "react-hooks": PIN_ELEVEN },
    },
    expectedAccepted: 0,
    expectedCountedHashes: [],
    expectedDrops: [{ actual: 0, expected: PIN_ELEVEN, plugin: "react-hooks" }],
    expectedFail: true,
    findings: [],
    label: "missing coverage row for a pinned plugin fails with actual 0",
    pluginCoverage: [{ captured: PIN_TWO, plugin: "eslint" }],
  },
];

const GROUPED_ALLOWLIST: AcceptedDifferences = {
  entries: [
    {
      caseHashes: ["hash-accepted-miss", "hash-stale-entry"],
      reason: "Grouped allowlist rationale",
      rule: "no-var",
    },
  ],
  pinnedCounts: { eslint: PIN_TWO },
};

describe("parity comparator and accepted differences", () => {
  it.each(GATE_CASES)(
    "$label",
    ({
      acceptedDifferences,
      expectedAccepted,
      expectedCountedHashes,
      expectedDrops,
      expectedFail,
      findings,
      pluginCoverage,
    }) => {
      const [firstFinding] = findings;
      const evaluation = evaluateParityResults({
        acceptedDifferences,
        comparableRuleIds: firstFinding == null ? [] : [firstFinding.rule],
        pluginCoverage,
        ruleResults:
          firstFinding == null
            ? []
            : [
                {
                  findings,
                  matchingOptionComparedCount: 1,
                  oxlintRuleId: firstFinding.rule,
                },
              ],
      });

      expect(evaluation.shouldFail).toBe(expectedFail);
      expect(evaluation.acceptedCount).toBe(expectedAccepted);
      expect(evaluation.countedFindings.map((item) => item.caseHash)).toEqual(
        expectedCountedHashes,
      );
      expect(evaluation.pinnedCountDrops).toEqual(expectedDrops);
    },
  );

  it("expands grouped allowlist entries to flag only unmatched hashes as stale", () => {
    const evaluation = evaluateParityResults({
      acceptedDifferences: GROUPED_ALLOWLIST,
      comparableRuleIds: ["no-var"],
      pluginCoverage: [{ captured: PIN_TWO, plugin: "eslint" }],
      ruleResults: [
        {
          findings: [makeFinding({ caseHash: "hash-accepted-miss" })],
          matchingOptionComparedCount: 1,
          oxlintRuleId: "no-var",
        },
      ],
    });

    expect(evaluation.shouldFail).toBe(false);
    expect(evaluation.acceptedCount).toBe(1);
    expect(evaluation.staleEntries).toEqual([
      {
        caseHash: "hash-stale-entry",
        reason: "Grouped allowlist rationale",
        rule: "no-var",
      },
    ]);
  });

  it("reports comparable rules with zero matching-option coverage without failing", () => {
    const evaluation = evaluateParityResults({
      acceptedDifferences: { entries: [], pinnedCounts: {} },
      comparableRuleIds: [
        "jsx-a11y/anchor-has-content",
        "eqeqeq",
        "react/purity",
      ],
      pluginCoverage: [],
      ruleResults: [
        {
          findings: [],
          matchingOptionComparedCount: MATCHED_FOUR,
          oxlintRuleId: "jsx-a11y/anchor-has-content",
        },
        {
          findings: [],
          matchingOptionComparedCount: 0,
          oxlintRuleId: "eqeqeq",
        },
      ],
    });

    expect(evaluation.shouldFail).toBe(false);
    expect(evaluation.zeroMatchingOptionCoverageRules).toEqual([
      "eqeqeq",
      "react/purity",
    ]);
  });

  it("formats only blocking findings, pin drops, stale entries, and zero-coverage count", () => {
    const evaluation = evaluateParityResults({
      acceptedDifferences: {
        entries: [
          {
            caseHashes: ["stale-1"],
            reason: "No longer reproduces",
            rule: "no-var",
          },
        ],
        pinnedCounts: { eslint: PIN_TEN },
      },
      comparableRuleIds: ["no-var", "eqeqeq"],
      pluginCoverage: [{ captured: CAPTURED_NINE, plugin: "eslint" }],
      ruleResults: [
        {
          findings: [
            makeFinding({
              caseHash: "miss-1",
              code: "var bad = 1;",
              filename: "bad.js",
              kind: "miss",
              options: ["always"],
            }),
            makeFinding({
              caseHash: "fp-1",
              code: "const ok = 1;",
              kind: "false-positive",
              options: [],
            }),
          ],
          matchingOptionComparedCount: 2,
          oxlintRuleId: "no-var",
        },
      ],
    });

    expect(formatParityOutput(evaluation)).toBe(
      [
        'MISS: no-var [miss-1] opts=["always"] bad.js "var bad = 1;"',
        'FALSE POSITIVE: no-var [fp-1] opts=[] "const ok = 1;"',
        "PINNED DROP: eslint captured 9 < pinned 10",
        "Stale accepted-difference entries: 1",
        "  STALE ENTRY: no-var [stale-1] No longer reproduces",
        "Rules with zero matching-option coverage: 1",
      ].join("\n"),
    );
  });
});
