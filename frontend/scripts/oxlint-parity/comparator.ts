import accepted from "./accepted-differences.json" with { type: "json" };
import type {
  AcceptedDifferences,
  CapturedCase,
  EslintCaseVerdict,
  OxlintCaseVerdict,
} from "./types.ts";
import { acceptedDifferencesSchema, isUsableVerdict } from "./types.ts";

const MAX_SNIPPET_LENGTH = 100;
const acceptedDifferences = acceptedDifferencesSchema.parse(accepted);

export interface ParityFinding {
  readonly matchesConfigOptions: boolean;
  readonly testCase: CapturedCase;
}

export interface ParityReport {
  readonly shouldFail: boolean;
  readonly text: string;
}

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
  entries: AcceptedDifferences,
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

export const evaluateParityResults = (
  findings: readonly ParityFinding[],
  uncoveredCount: number,
): ParityReport => {
  const seen = new Map<string, boolean>(
    acceptedDifferences.flatMap((group) =>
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

  const shouldFail = lines.length > 0;
  lines.push(
    ...staleLines(acceptedDifferences, seen),
    `Rules with zero matching-option coverage: ${String(uncoveredCount)}`,
  );
  return { shouldFail, text: lines.join("\n") };
};
