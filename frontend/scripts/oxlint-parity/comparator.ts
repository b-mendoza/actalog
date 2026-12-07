import { readFileSync } from "node:fs";
import path from "node:path";

import type {
  AcceptedDifferenceEntry,
  AcceptedDifferences,
  ParityEvaluation,
  ParityFinding,
  PinnedCountDrop,
  PluginAdapterId,
  PluginCoverage,
  RuleParityResult,
} from "./types.ts";
import { acceptedDifferencesSchema } from "./types.ts";

const ACCEPTED_PATH = path.join(
  import.meta.dirname,
  "accepted-differences.json",
);
const STRING_COLLATOR = new Intl.Collator("en");

export const loadAcceptedDifferences = (): AcceptedDifferences => {
  const raw = readFileSync(ACCEPTED_PATH, "utf-8");
  return acceptedDifferencesSchema.parse(JSON.parse(raw));
};

const entryKey = (rule: string, caseHash: string) => `${rule}::${caseHash}`;

interface PinScope {
  readonly pluginFilter?: PluginAdapterId;
  readonly ruleFilter?: string;
}

const selectPinnedCountsInScope = (
  pinnedCounts: Readonly<Record<string, number>>,
  scope: PinScope,
): ReadonlyArray<readonly [string, number]> => {
  if (scope.ruleFilter != null) {
    return [];
  }
  if (scope.pluginFilter != null) {
    const expected = pinnedCounts[scope.pluginFilter];
    return expected == null ? [] : [[scope.pluginFilter, expected]];
  }
  return Object.entries(pinnedCounts);
};

const findPinnedCountDrops = (
  pinnedCounts: Readonly<Record<string, number>>,
  pluginCoverage: readonly PluginCoverage[],
  scope: PinScope,
): PinnedCountDrop[] => {
  const coverageByPlugin = new Map<string, number>(
    pluginCoverage.map((item) => [item.plugin, item.captured]),
  );
  const drops: PinnedCountDrop[] = [];
  for (const [plugin, expected] of selectPinnedCountsInScope(
    pinnedCounts,
    scope,
  )) {
    const actual = coverageByPlugin.get(plugin) ?? 0;
    if (actual < expected) {
      drops.push({ actual, expected, plugin });
    }
  }
  return drops;
};

type FindingBucket = "accepted" | "informational" | "miss" | "false-positive";

const classifyFinding = (
  finding: ParityFinding,
  acceptedMap: ReadonlyMap<string, AcceptedDifferenceEntry>,
): FindingBucket => {
  if (acceptedMap.has(entryKey(finding.rule, finding.caseHash))) {
    return "accepted";
  }
  if (!finding.matchesConfigOptions) {
    return "informational";
  }
  return finding.kind;
};

interface EvaluateParityInput {
  readonly acceptedDifferences: AcceptedDifferences;
  readonly pluginCoverage: readonly PluginCoverage[];
  readonly pluginFilter?: PluginAdapterId;
  readonly ruleFilter?: string;
  readonly ruleResults: readonly RuleParityResult[];
}

const tallyAllFindings = (
  allFindings: readonly ParityFinding[],
  acceptedMap: ReadonlyMap<string, AcceptedDifferenceEntry>,
): {
  readonly acceptedCount: number;
  readonly countedFalsePositiveCount: number;
  readonly countedFindings: readonly ParityFinding[];
  readonly countedMissCount: number;
  readonly informationalCount: number;
  readonly matchedKeys: ReadonlySet<string>;
} => {
  const matchedKeys = new Set<string>();
  const countedFindings: ParityFinding[] = [];
  let acceptedCount = 0;
  let informationalCount = 0;

  for (const finding of allFindings) {
    const bucket = classifyFinding(finding, acceptedMap);
    if (bucket === "accepted") {
      matchedKeys.add(entryKey(finding.rule, finding.caseHash));
      acceptedCount += 1;
    } else if (bucket === "informational") {
      informationalCount += 1;
    } else {
      countedFindings.push(finding);
    }
  }

  const countedMissCount = countedFindings.filter(
    (finding) => finding.kind === "miss",
  ).length;
  const countedFalsePositiveCount = countedFindings.length - countedMissCount;

  return {
    acceptedCount,
    countedFalsePositiveCount,
    countedFindings,
    countedMissCount,
    informationalCount,
    matchedKeys,
  };
};

export const evaluateParityResults = ({
  acceptedDifferences,
  pluginCoverage,
  pluginFilter,
  ruleFilter,
  ruleResults,
}: EvaluateParityInput): ParityEvaluation => {
  const acceptedMap = new Map<string, AcceptedDifferenceEntry>(
    acceptedDifferences.entries.map((entry) => [
      entryKey(entry.rule, entry.caseHash),
      entry,
    ]),
  );
  const allFindings = ruleResults.flatMap((result) => result.findings);
  const tally = tallyAllFindings(allFindings, acceptedMap);

  const selectedRuleIds =
    pluginFilter == null && ruleFilter == null
      ? null
      : new Set(ruleResults.map((result) => result.oxlintRuleId));
  const staleEntries = acceptedDifferences.entries.filter(
    (entry) =>
      (selectedRuleIds == null || selectedRuleIds.has(entry.rule)) &&
      !tally.matchedKeys.has(entryKey(entry.rule, entry.caseHash)),
  );
  const pinnedCountDrops = findPinnedCountDrops(
    acceptedDifferences.pinnedCounts,
    pluginCoverage,
    {
      ...(pluginFilter != null && { pluginFilter }),
      ...(ruleFilter != null && { ruleFilter }),
    },
  );
  const zeroMatchingOptionCoverageRules = ruleResults
    .filter(
      (result) =>
        !result.nativeOnly && result.matchingOptionComparedCount === 0,
    )
    .map((result) => result.oxlintRuleId)
    .toSorted((left, right) => STRING_COLLATOR.compare(left, right));
  const shouldFail =
    tally.countedMissCount > 0 ||
    tally.countedFalsePositiveCount > 0 ||
    pinnedCountDrops.length > 0;

  return {
    acceptedCount: tally.acceptedCount,
    countedFalsePositiveCount: tally.countedFalsePositiveCount,
    countedFindings: tally.countedFindings,
    countedMissCount: tally.countedMissCount,
    informationalCount: tally.informationalCount,
    pinnedCountDrops,
    shouldFail,
    staleEntries,
    zeroMatchingOptionCoverageRules,
  };
};
