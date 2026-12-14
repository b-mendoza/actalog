import path from "node:path";

import { PLUGIN_ADAPTERS } from "./adapters.ts";
import type { ParityFinding, ParityReport } from "./comparator.ts";
import {
  evaluateParityResults,
  loadAcceptedDifferences,
} from "./comparator.ts";
import { evaluateRuleCases } from "./evaluate-rule.ts";
import type { EnabledNativeRule } from "./oxlint-config.ts";
import { loadEnabledNativeRules } from "./oxlint-config.ts";
import { captureFromFiles } from "./recorder.ts";
import type { PreparedUpstreamSource } from "./sources.ts";
import { loadSourcesConfig, prepareUpstreamSource } from "./sources.ts";
import type {
  AcceptedDifferences,
  CapturedCase,
  SourceEntry,
} from "./types.ts";

interface ParityRunOptions {
  readonly acceptedDifferences?: AcceptedDifferences;
  readonly onProgress?: (message: string) => void;
  readonly oxlintBin?: string;
  readonly prepareSource?: (
    entry: SourceEntry,
  ) => Promise<PreparedUpstreamSource>;
  readonly rules?: readonly EnabledNativeRule[];
}

const captureAdapterRules = async (
  adapter: (typeof PLUGIN_ADAPTERS)[number],
  rules: readonly EnabledNativeRule[],
  context: {
    readonly onProgress: ParityRunOptions["onProgress"];
    readonly sourceRoot: string;
  },
): Promise<readonly CapturedCase[]> => {
  const files = rules.flatMap((rule) =>
    adapter
      .findTestFiles(context.sourceRoot, rule.shortName)
      .map((filePath) => ({ filePath, ruleName: rule.oxlintRuleId })),
  );
  context.onProgress?.(
    `[${adapter.id}] capturing ${String(files.length)} test files for ${String(rules.length)} rules...`,
  );
  const fixturesRootDirectory =
    adapter.fixturesSubpath == null
      ? undefined
      : path.join(context.sourceRoot, adapter.fixturesSubpath);
  return captureFromFiles({
    adapter: adapter.id,
    files,
    ...(fixturesRootDirectory != null && {
      fixturesRootDir: fixturesRootDirectory,
    }),
    sourceRoot: context.sourceRoot,
  });
};

const getSourceEntry = (
  sourcesById: ReadonlyMap<string, SourceEntry>,
  pluginId: string,
): SourceEntry => {
  const sourceEntry = sourcesById.get(pluginId);
  if (sourceEntry == null) {
    throw new Error(`Missing sources.json entry for plugin ${pluginId}`);
  }
  return sourceEntry;
};

export const runParityHarness = async (
  options: ParityRunOptions = {},
): Promise<ParityReport> => {
  const allRules = options.rules ?? loadEnabledNativeRules();
  const rulesByPlugin = Map.groupBy(allRules, (rule) => rule.plugin);
  const sourcesById = new Map(
    loadSourcesConfig().map((entry) => [entry.id, entry]),
  );
  const prepareSource =
    options.prepareSource ??
    (async (entry: SourceEntry) => prepareUpstreamSource(entry, false));

  const capturedByPlugin = new Map<string, number>();
  const findings: ParityFinding[] = [];
  let uncoveredCount = allRules.length;

  const replayRules = async (
    rules: readonly EnabledNativeRule[],
    cases: readonly CapturedCase[],
  ): Promise<void> => {
    const casesByRule = Map.groupBy(cases, (item) => item.rule);
    for (const rule of rules) {
      // oxlint-disable-next-line no-await-in-loop -- Rules run sequentially so type-aware TS memory stays bounded.
      const result = await evaluateRuleCases(
        rule,
        casesByRule.get(rule.oxlintRuleId) ?? [],
        options.oxlintBin,
      );
      findings.push(...result.findings);
      if (result.covered) {
        uncoveredCount -= 1;
      }
    }
  };

  const runAdapter = async (
    adapter: (typeof PLUGIN_ADAPTERS)[number],
    rules: readonly EnabledNativeRule[],
  ): Promise<void> => {
    const sourceEntry = getSourceEntry(sourcesById, adapter.id);
    options.onProgress?.(`[${adapter.id}] ensuring upstream source...`);
    const preparedSource = await prepareSource(sourceEntry);
    try {
      const cases = await captureAdapterRules(adapter, rules, {
        onProgress: options.onProgress,
        sourceRoot: preparedSource.sourceRoot,
      });
      capturedByPlugin.set(adapter.id, cases.length);
      await replayRules(rules, cases);
    } finally {
      await preparedSource.cleanup();
    }
  };

  for (const adapter of PLUGIN_ADAPTERS) {
    const rules = rulesByPlugin.get(adapter.id);
    if (rules != null) {
      // oxlint-disable-next-line no-await-in-loop -- Adapters run in deterministic design order, each inside its own source lifetime.
      await runAdapter(adapter, rules);
    }
  }

  return evaluateParityResults({
    acceptedDifferences:
      options.acceptedDifferences ?? loadAcceptedDifferences(),
    capturedByPlugin,
    findings,
    uncoveredCount,
  });
};
