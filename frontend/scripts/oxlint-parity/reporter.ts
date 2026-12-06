import type { ParityRunOutput } from "./engine.ts";
import type { ParityFinding, UnsupportedScopeSkip } from "./types.ts";

const MAX_SNIPPET_LENGTH = 100;
const STRING_COLLATOR = new Intl.Collator("en");

const countUnsupportedScopeSkips = (
  skips: readonly UnsupportedScopeSkip[] | undefined,
): number => (skips ?? []).reduce((sum, entry) => sum + entry.caseCount, 0);

const truncateSnippet = (code: string): string => {
  const singleLine = code.replaceAll(/\s+/gv, " ").trim();
  return singleLine.length <= MAX_SNIPPET_LENGTH
    ? singleLine
    : `${singleLine.slice(0, MAX_SNIPPET_LENGTH)}...`;
};

const formatCoverageSection = (output: ParityRunOutput): string[] => {
  const lines = [
    "=== Per-Plugin Coverage ===",
    "plugin | captured | compared | skipped | capture-failures",
  ];
  for (const coverage of output.pluginCoverage) {
    lines.push(
      `${coverage.plugin} | ${String(coverage.captured)} | ${String(coverage.compared)} | ${String(coverage.skipped)} | ${String(coverage.failures)}`,
    );
  }
  return lines;
};

interface RuleFindingBucket {
  readonly fps: ParityFinding[];
  readonly misses: ParityFinding[];
}

const groupFindingsByRule = (
  findings: readonly ParityFinding[],
): Map<string, RuleFindingBucket> => {
  const byRule = new Map<string, RuleFindingBucket>();
  for (const finding of findings) {
    let bucket = byRule.get(finding.rule);
    if (bucket == null) {
      bucket = { fps: [], misses: [] };
      byRule.set(finding.rule, bucket);
    }
    if (finding.kind === "miss") {
      bucket.misses.push(finding);
    } else {
      bucket.fps.push(finding);
    }
  }
  return byRule;
};

const formatCountedFindingsSection = (output: ParityRunOutput): string[] => {
  const byRule = groupFindingsByRule(output.evaluation.countedFindings);
  const unsortedEntries: Array<[string, RuleFindingBucket]> = [...byRule];
  const sortedEntries = unsortedEntries.toSorted(([left], [right]) =>
    STRING_COLLATOR.compare(left, right),
  );

  const lines = [
    "",
    "=== Counted Findings (Matching Config Options) ===",
    "rule | MISS | FP | example",
  ];
  for (const [rule, bucket] of sortedEntries) {
    const sample = bucket.misses[0] ?? bucket.fps[0];
    const exampleText =
      sample == null
        ? ""
        : `${sample.kind} [${sample.caseHash}] opts=${JSON.stringify(sample.options)} code=${JSON.stringify(truncateSnippet(sample.code))}`;
    lines.push(
      `${rule} | ${String(bucket.misses.length)} | ${String(bucket.fps.length)} | ${exampleText}`,
    );
  }
  return lines;
};

const formatRuleSummarySection = (output: ParityRunOutput): string[] => {
  const lines = [
    "",
    "=== Per-Rule Summary ===",
    "rule | plugin | agree | matched-opts | findings | unsupported-opts | unsupported-scope | skipped | failures | note",
  ];
  for (const rule of output.ruleResults) {
    const unsupportedScopeCount = countUnsupportedScopeSkips(
      rule.unsupportedScopeSkips,
    );
    const note =
      rule.notComparedReason ??
      (!rule.nativeOnly && rule.matchingOptionComparedCount === 0
        ? "no matching-option comparisons"
        : "");
    lines.push(
      `${rule.oxlintRuleId} | ${rule.plugin} | ${String(rule.agreeCount)} | ${String(rule.matchingOptionComparedCount)} | ${String(rule.findings.length)} | ${String(rule.unsupportedOptionGroups.length)} | ${String(unsupportedScopeCount)} | ${String(rule.skippedCount)} | ${String(rule.captureFailures)} | ${note}`,
    );
  }
  return lines;
};

const formatFooterSection = (output: ParityRunOutput): string[] => {
  const { evaluation } = output;
  const unsupportedGroups = output.ruleResults.flatMap(
    (rule) => rule.unsupportedOptionGroups,
  );
  const unsupportedScopeSkips = output.ruleResults.flatMap(
    (rule) => rule.unsupportedScopeSkips ?? [],
  );
  const unsupportedScopeCount = countUnsupportedScopeSkips(
    unsupportedScopeSkips,
  );
  const nativeOnlyRules = output.ruleResults
    .filter((rule) => rule.nativeOnly)
    .map((rule) => rule.oxlintRuleId);

  const lines = [
    "",
    "=== Summary ===",
    `Counted MISS: ${String(evaluation.countedMissCount)}`,
    `Counted FALSE POSITIVE: ${String(evaluation.countedFalsePositiveCount)}`,
    `Accepted differences matched: ${String(evaluation.acceptedCount)}`,
    `Informational findings (non-matching options): ${String(evaluation.informationalCount)}`,
    `Unsupported-option groups: ${String(unsupportedGroups.length)}`,
    `Unsupported-scope skips: ${String(unsupportedScopeCount)}`,
    `Rules with zero matching-option coverage (${String(evaluation.zeroMatchingOptionCoverageRules.length)}): ${evaluation.zeroMatchingOptionCoverageRules.join(", ")}`,
    `Native-only rules (${String(nativeOnlyRules.length)}): ${nativeOnlyRules.join(", ")}`,
    `Stale accepted-difference entries: ${String(evaluation.staleEntries.length)}`,
    `Pinned-count drops: ${String(evaluation.pinnedCountDrops.length)}`,
  ];

  for (const skip of unsupportedScopeSkips) {
    const label = skip.caseCount === 1 ? "case" : "cases";
    lines.push(
      `  UNSUPPORTED SCOPE: ${skip.rule} [${skip.scope}] ${String(skip.caseCount)} ${label} - ${skip.reason}`,
    );
  }
  for (const drop of evaluation.pinnedCountDrops) {
    lines.push(
      `  PINNED DROP: ${drop.plugin} captured ${String(drop.actual)} < pinned ${String(drop.expected)}`,
    );
  }
  for (const stale of evaluation.staleEntries) {
    lines.push(
      `  STALE ENTRY: ${stale.rule} [${stale.caseHash}] ${stale.reason}`,
    );
  }
  return lines;
};

export const formatParityReport = (output: ParityRunOutput): string =>
  [
    ...formatCoverageSection(output),
    ...formatCountedFindingsSection(output),
    ...formatRuleSummarySection(output),
    ...formatFooterSection(output),
  ].join("\n");
