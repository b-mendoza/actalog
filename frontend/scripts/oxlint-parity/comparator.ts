import { readFileSync } from "node:fs";
import path from "node:path";

import type {
  AcceptedDifferenceEntry,
  AcceptedDifferences,
  ParityEvaluation,
  ParityFinding,
  PinnedCountDrop,
} from "./types.ts";
import { acceptedDifferencesSchema } from "./types.ts";

const ACCEPTED_PATH = path.join(
  import.meta.dirname,
  "accepted-differences.json",
);
const MAX_SNIPPET_LENGTH = 100;
const STRING_COLLATOR = new Intl.Collator("en");

export const loadAcceptedDifferences = (): AcceptedDifferences => {
  const raw = readFileSync(ACCEPTED_PATH, "utf-8");
  return acceptedDifferencesSchema.parse(JSON.parse(raw));
};

const entryKey = (rule: string, caseHash: string) => `${rule}::${caseHash}`;

const expandAcceptedEntries = (
  acceptedDifferences: AcceptedDifferences,
): AcceptedDifferenceEntry[] =>
  acceptedDifferences.entries.flatMap((group) =>
    group.caseHashes.map((caseHash) => ({
      caseHash,
      reason: group.reason,
      rule: group.rule,
    })),
  );

interface PluginCapturedCount {
  readonly captured: number;
  readonly plugin: string;
}

interface RuleEvaluationSummary {
  readonly findings: readonly ParityFinding[];
  readonly matchingOptionComparedCount: number;
  readonly oxlintRuleId: string;
}

const findPinnedCountDrops = (
  pinnedCounts: Readonly<Record<string, number>>,
  pluginCoverage: readonly PluginCapturedCount[],
): PinnedCountDrop[] => {
  const coverageByPlugin = new Map<string, number>(
    pluginCoverage.map((item) => [item.plugin, item.captured]),
  );
  const drops: PinnedCountDrop[] = [];
  for (const [plugin, expected] of Object.entries(pinnedCounts)) {
    const actual = coverageByPlugin.get(plugin) ?? 0;
    if (actual < expected) {
      drops.push({ actual, expected, plugin });
    }
  }
  return drops;
};

interface EvaluateParityInput {
  readonly acceptedDifferences: AcceptedDifferences;
  readonly comparableRuleIds: readonly string[];
  readonly pluginCoverage: readonly PluginCapturedCount[];
  readonly ruleResults: readonly RuleEvaluationSummary[];
}

export const evaluateParityResults = ({
  acceptedDifferences,
  comparableRuleIds,
  pluginCoverage,
  ruleResults,
}: EvaluateParityInput): ParityEvaluation => {
  const flatEntries = expandAcceptedEntries(acceptedDifferences);
  const acceptedKeys = new Set(
    flatEntries.map((entry) => entryKey(entry.rule, entry.caseHash)),
  );
  const matchedKeys = new Set<string>();
  const countedFindings: ParityFinding[] = [];
  let acceptedCount = 0;

  for (const result of ruleResults) {
    for (const finding of result.findings) {
      const key = entryKey(finding.rule, finding.caseHash);
      if (acceptedKeys.has(key)) {
        matchedKeys.add(key);
        acceptedCount += 1;
      } else if (finding.matchesConfigOptions) {
        countedFindings.push(finding);
      }
    }
  }

  const staleEntries = flatEntries.filter(
    (entry) => !matchedKeys.has(entryKey(entry.rule, entry.caseHash)),
  );
  const pinnedCountDrops = findPinnedCountDrops(
    acceptedDifferences.pinnedCounts,
    pluginCoverage,
  );
  const comparedByRule = new Map(
    ruleResults.map((result) => [
      result.oxlintRuleId,
      result.matchingOptionComparedCount,
    ]),
  );
  const zeroMatchingOptionCoverageRules = comparableRuleIds
    .filter((ruleId) => (comparedByRule.get(ruleId) ?? 0) === 0)
    .toSorted((left, right) => STRING_COLLATOR.compare(left, right));

  return {
    acceptedCount,
    countedFindings,
    pinnedCountDrops,
    shouldFail: countedFindings.length > 0 || pinnedCountDrops.length > 0,
    staleEntries,
    zeroMatchingOptionCoverageRules,
  };
};

const truncateSnippet = (code: string): string => {
  const singleLine = code.replaceAll(/\s+/gv, " ").trim();
  return singleLine.length <= MAX_SNIPPET_LENGTH
    ? singleLine
    : `${singleLine.slice(0, MAX_SNIPPET_LENGTH)}...`;
};

export const formatParityOutput = (evaluation: ParityEvaluation): string => {
  const lines: string[] = [];
  for (const finding of evaluation.countedFindings) {
    const kind = finding.kind === "miss" ? "MISS" : "FALSE POSITIVE";
    const clue =
      finding.filename == null
        ? JSON.stringify(truncateSnippet(finding.code))
        : `${finding.filename} ${JSON.stringify(truncateSnippet(finding.code))}`;
    lines.push(
      `${kind}: ${finding.rule} [${finding.caseHash}] opts=${JSON.stringify(finding.options)} ${clue}`,
    );
  }
  for (const drop of evaluation.pinnedCountDrops) {
    lines.push(
      `PINNED DROP: ${drop.plugin} captured ${String(drop.actual)} < pinned ${String(drop.expected)}`,
    );
  }
  lines.push(
    `Stale accepted-difference entries: ${String(evaluation.staleEntries.length)}`,
  );
  for (const stale of evaluation.staleEntries) {
    lines.push(
      `  STALE ENTRY: ${stale.rule} [${stale.caseHash}] ${stale.reason}`,
    );
  }
  lines.push(
    `Rules with zero matching-option coverage: ${String(evaluation.zeroMatchingOptionCoverageRules.length)}`,
  );
  return lines.join("\n");
};
