import { readFileSync } from "node:fs";
import path from "node:path";

import type {
  AcceptedDifferences,
  CapturedCase,
  EslintCaseVerdict,
  OxlintCaseVerdict,
} from "./types.ts";
import { acceptedDifferencesSchema, isUsableVerdict } from "./types.ts";

const ACCEPTED_PATH = path.join(
  import.meta.dirname,
  "accepted-differences.json",
);
const MAX_SNIPPET_LENGTH = 100;

export interface ParityFinding {
  readonly matchesConfigOptions: boolean;
  readonly testCase: CapturedCase;
}

export interface ParityReport {
  readonly shouldFail: boolean;
  readonly text: string;
}

interface EvaluateParityInput {
  readonly acceptedDifferences: AcceptedDifferences;
  readonly capturedByPlugin: ReadonlyMap<string, number>;
  readonly findings: readonly ParityFinding[];
  readonly uncoveredCount: number;
}

export const loadAcceptedDifferences = (): AcceptedDifferences => {
  const raw = readFileSync(ACCEPTED_PATH, "utf-8");
  return acceptedDifferencesSchema.parse(JSON.parse(raw));
};

export const canCompareCase = (
  testCase: CapturedCase,
  eslint: EslintCaseVerdict | undefined,
  oxlint: OxlintCaseVerdict | undefined,
): boolean =>
  eslint === (testCase.kind === "invalid" ? "report" : "clean") &&
  isUsableVerdict(oxlint);

const entryKey = (rule: string, caseHash: string) => `${rule}::${caseHash}`;

const truncateSnippet = (code: string): string => {
  const singleLine = code.replaceAll(/\s+/gv, " ").trim();
  return singleLine.length <= MAX_SNIPPET_LENGTH
    ? singleLine
    : `${singleLine.slice(0, MAX_SNIPPET_LENGTH)}...`;
};

const formatFinding = ({ testCase }: ParityFinding): string => {
  const kind = testCase.kind === "invalid" ? "MISS" : "FALSE POSITIVE";
  const snippet = JSON.stringify(truncateSnippet(testCase.code));
  const clue =
    testCase.filename == null ? snippet : `${testCase.filename} ${snippet}`;
  return `${kind}: ${testCase.rule} [${testCase.caseHash}] opts=${JSON.stringify(testCase.options)} ${clue}`;
};

const staleLines = (
  entries: AcceptedDifferences["entries"],
  seen: ReadonlyMap<string, boolean>,
): string[] => {
  const details: string[] = [];
  for (const group of entries) {
    for (const caseHash of group.caseHashes) {
      if (seen.get(entryKey(group.rule, caseHash)) !== true) {
        details.push(
          `  STALE ENTRY: ${group.rule} [${caseHash}] ${group.reason}`,
        );
      }
    }
  }
  return [
    `Stale accepted-difference entries: ${String(details.length)}`,
    ...details,
  ];
};

export const evaluateParityResults = ({
  acceptedDifferences,
  capturedByPlugin,
  findings,
  uncoveredCount,
}: EvaluateParityInput): ParityReport => {
  const seen = new Map<string, boolean>(
    acceptedDifferences.entries.flatMap((group) =>
      group.caseHashes.map((caseHash): [string, boolean] => [
        entryKey(group.rule, caseHash),
        false,
      ]),
    ),
  );

  const lines: string[] = [];
  for (const finding of findings) {
    const key = entryKey(finding.testCase.rule, finding.testCase.caseHash);
    if (seen.has(key)) {
      seen.set(key, true);
    } else if (finding.matchesConfigOptions) {
      lines.push(formatFinding(finding));
    }
  }

  for (const [plugin, expected] of Object.entries(
    acceptedDifferences.pinnedCounts,
  )) {
    const actual = capturedByPlugin.get(plugin) ?? 0;
    if (actual < expected) {
      lines.push(
        `PINNED DROP: ${plugin} captured ${String(actual)} < pinned ${String(expected)}`,
      );
    }
  }

  const shouldFail = lines.length > 0;
  lines.push(
    ...staleLines(acceptedDifferences.entries, seen),
    `Rules with zero matching-option coverage: ${String(uncoveredCount)}`,
  );

  return {
    shouldFail,
    text: lines.join("\n"),
  };
};
