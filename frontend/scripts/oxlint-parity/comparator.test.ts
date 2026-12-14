import { describe, expect, it } from "vitest";

import type { ParityFinding } from "./comparator.ts";
import { evaluateParityResults } from "./comparator.ts";
import type { AcceptedDifferences, CapturedCase } from "./types.ts";

const PIN_TEN = 10;
const PIN_ELEVEN = 11;
const PIN_TWO = 2;
const CAPTURED_NINE = 9;

const EMPTY_ACCEPTED: AcceptedDifferences = { entries: [], pinnedCounts: {} };
const EMPTY_CAPTURED: ReadonlyMap<string, number> = new Map();
const CLEAN_FOOTER = [
  "Stale accepted-difference entries: 0",
  "Rules with zero matching-option coverage: 0",
];

const makeFinding = (
  caseOverrides: Partial<CapturedCase> = {},
  doesMatchConfig = true,
): ParityFinding => ({
  matchesConfigOptions: doesMatchConfig,
  testCase: {
    caseHash: "hash-1",
    code: "var x = 1;",
    hasCustomParser: false,
    kind: "invalid",
    options: [],
    rule: "no-var",
    ...caseOverrides,
  },
});

const GATE_CASES = [
  {
    acceptedDifferences: EMPTY_ACCEPTED,
    capturedByPlugin: EMPTY_CAPTURED,
    expectedFail: true,
    expectedLines: [
      'MISS: no-var [hash-miss] opts=[] "var x = 1;"',
      ...CLEAN_FOOTER,
    ],
    findings: [makeFinding({ caseHash: "hash-miss" })],
    label: "unaccepted matching-option miss fails",
  },
  {
    acceptedDifferences: EMPTY_ACCEPTED,
    capturedByPlugin: EMPTY_CAPTURED,
    expectedFail: true,
    expectedLines: [
      'FALSE POSITIVE: no-var [hash-fp] opts=[] "const x = 1;"',
      ...CLEAN_FOOTER,
    ],
    findings: [
      makeFinding({
        caseHash: "hash-fp",
        code: "const x = 1;",
        kind: "valid",
      }),
    ],
    label: "unaccepted matching-option false positive fails",
  },
  {
    acceptedDifferences: EMPTY_ACCEPTED,
    capturedByPlugin: EMPTY_CAPTURED,
    expectedFail: false,
    expectedLines: CLEAN_FOOTER,
    findings: [
      makeFinding(
        { caseHash: "hash-non-matching", options: [{ someOtherOpt: true }] },
        false,
      ),
    ],
    label: "non-matching option finding does not fail",
  },
  {
    acceptedDifferences: {
      entries: [
        {
          caseHashes: ["hash-approved"],
          reason: "Proven harness artifact",
          rule: "no-var",
        },
      ],
      pinnedCounts: {},
    } satisfies AcceptedDifferences,
    capturedByPlugin: EMPTY_CAPTURED,
    expectedFail: false,
    expectedLines: CLEAN_FOOTER,
    findings: [makeFinding({ caseHash: "hash-approved" })],
    label: "approved rule and hash pair passes",
  },
  {
    acceptedDifferences: {
      entries: [
        {
          caseHashes: ["shared-hash"],
          reason: "Approved only for eqeqeq",
          rule: "eqeqeq",
        },
      ],
      pinnedCounts: {},
    } satisfies AcceptedDifferences,
    capturedByPlugin: EMPTY_CAPTURED,
    expectedFail: true,
    expectedLines: [
      'MISS: no-var [shared-hash] opts=[] "var x = 1;"',
      "Stale accepted-difference entries: 1",
      "  STALE ENTRY: eqeqeq [shared-hash] Approved only for eqeqeq",
      "Rules with zero matching-option coverage: 0",
    ],
    findings: [makeFinding({ caseHash: "shared-hash", rule: "no-var" })],
    label: "approval for another rule with the same hash still fails",
  },
  {
    acceptedDifferences: { entries: [], pinnedCounts: { eslint: PIN_TEN } },
    capturedByPlugin: new Map([["eslint", CAPTURED_NINE]]),
    expectedFail: true,
    expectedLines: [
      "PINNED DROP: eslint captured 9 < pinned 10",
      ...CLEAN_FOOTER,
    ],
    findings: [],
    label: "capture count below pin fails",
  },
  {
    acceptedDifferences: { entries: [], pinnedCounts: { eslint: PIN_TWO } },
    capturedByPlugin: new Map([["eslint", PIN_TWO]]),
    expectedFail: false,
    expectedLines: CLEAN_FOOTER,
    findings: [],
    label: "capture count matching pin passes",
  },
  {
    acceptedDifferences: {
      entries: [],
      pinnedCounts: { eslint: PIN_TWO, "react-hooks": PIN_ELEVEN },
    },
    capturedByPlugin: new Map([["eslint", PIN_TWO]]),
    expectedFail: true,
    expectedLines: [
      "PINNED DROP: react-hooks captured 0 < pinned 11",
      ...CLEAN_FOOTER,
    ],
    findings: [],
    label: "missing coverage row for a pinned plugin fails with actual 0",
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

const DUPLICATE_APPROVAL_ALLOWLIST: AcceptedDifferences = {
  entries: [
    {
      caseHashes: ["hash-repeated", "hash-unconfigured"],
      reason: "Approved findings stay reusable",
      rule: "no-var",
    },
    {
      caseHashes: ["hash-dup-stale"],
      reason: "First stale reason",
      rule: "no-var",
    },
    {
      caseHashes: ["hash-dup-stale"],
      reason: "Second stale reason",
      rule: "no-var",
    },
  ],
  pinnedCounts: {},
};

describe("parity comparator and accepted differences", () => {
  it.each(GATE_CASES)(
    "$label",
    ({
      acceptedDifferences,
      capturedByPlugin,
      expectedFail,
      expectedLines,
      findings,
    }) => {
      const report = evaluateParityResults({
        acceptedDifferences,
        capturedByPlugin,
        findings,
        uncoveredCount: 0,
      });

      expect(report).toEqual({
        shouldFail: expectedFail,
        text: expectedLines.join("\n"),
      });
    },
  );

  it("expands grouped allowlist entries to flag only unmatched hashes as stale", () => {
    const report = evaluateParityResults({
      acceptedDifferences: GROUPED_ALLOWLIST,
      capturedByPlugin: new Map([["eslint", PIN_TWO]]),
      findings: [makeFinding({ caseHash: "hash-accepted-miss" })],
      uncoveredCount: 0,
    });

    expect(report).toEqual({
      shouldFail: false,
      text: [
        "Stale accepted-difference entries: 1",
        "  STALE ENTRY: no-var [hash-stale-entry] Grouped allowlist rationale",
        "Rules with zero matching-option coverage: 0",
      ].join("\n"),
    });
  });

  it("keeps approvals reusable across option filters and preserves duplicate stale reasons", () => {
    const report = evaluateParityResults({
      acceptedDifferences: DUPLICATE_APPROVAL_ALLOWLIST,
      capturedByPlugin: new Map(),
      findings: [
        makeFinding({ caseHash: "hash-repeated" }),
        makeFinding({ caseHash: "hash-repeated" }),
        makeFinding(
          { caseHash: "hash-unconfigured", options: [{ other: true }] },
          false,
        ),
      ],
      uncoveredCount: 0,
    });

    expect(report).toEqual({
      shouldFail: false,
      text: [
        "Stale accepted-difference entries: 2",
        "  STALE ENTRY: no-var [hash-dup-stale] First stale reason",
        "  STALE ENTRY: no-var [hash-dup-stale] Second stale reason",
        "Rules with zero matching-option coverage: 0",
      ].join("\n"),
    });
  });

  it("formats only blocking findings, pin drops, stale entries, and zero-coverage count", () => {
    const report = evaluateParityResults({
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
      capturedByPlugin: new Map([["eslint", CAPTURED_NINE]]),
      findings: [
        makeFinding({
          caseHash: "miss-1",
          code: "var bad = 1;",
          filename: "bad.js",
          kind: "invalid",
          options: ["always"],
        }),
        makeFinding({
          caseHash: "fp-1",
          code: "const ok = 1;",
          kind: "valid",
          options: [],
        }),
      ],
      uncoveredCount: 1,
    });

    expect(report.text).toBe(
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
