import path from "node:path";

import { PLUGIN_ADAPTERS } from "./adapters.ts";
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
  CaptureFailure,
  CaptureFileTarget,
  ParityEvaluation,
  PluginCoverage,
  RuleParityResult,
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

export interface ParityRunOutput {
  readonly evaluation: ParityEvaluation;
  readonly pluginCoverage: readonly PluginCoverage[];
  readonly ruleResults: readonly RuleParityResult[];
}

type PluginAdapter = (typeof PLUGIN_ADAPTERS)[number];

const collectPluginFileTargets = (
  rules: readonly EnabledNativeRule[],
  findTestFiles: (sourceRoot: string, shortName: string) => string[],
  sourceRoot: string,
): {
  readonly fileTargets: readonly CaptureFileTarget[];
  readonly fileToOxlintRule: ReadonlyMap<string, string>;
} => {
  const fileTargets: CaptureFileTarget[] = [];
  const fileToOxlintRule = new Map<string, string>();
  for (const rule of rules) {
    for (const filePath of findTestFiles(sourceRoot, rule.shortName)) {
      fileTargets.push({ filePath, ruleName: rule.oxlintRuleId });
      fileToOxlintRule.set(filePath, rule.oxlintRuleId);
    }
  }
  return { fileTargets, fileToOxlintRule };
};

const countUnsupportedOptionsFailures = (
  failures: readonly CaptureFailure[],
  fileToOxlintRule: ReadonlyMap<string, string>,
): ReadonlyMap<string, number> => {
  const counts = new Map<string, number>();
  for (const failure of failures) {
    if (failure.kind !== "unsupported-options") {
      continue;
    }
    const ruleId = fileToOxlintRule.get(failure.filePath) ?? failure.ruleName;
    counts.set(ruleId, (counts.get(ruleId) ?? 0) + 1);
  }
  return counts;
};

const evaluateAdapterRules = async (input: {
  readonly adapter: PluginAdapter;
  readonly casesByRule: ReadonlyMap<string, readonly CapturedCase[]>;
  readonly oxlintBin?: string;
  readonly rules: readonly EnabledNativeRule[];
  readonly sourceRoot: string;
  readonly unsupportedOptionsByRule: ReadonlyMap<string, number>;
}): Promise<{
  readonly ruleResults: readonly RuleParityResult[];
  readonly totalCompared: number;
  readonly totalSkipped: number;
}> => {
  const ruleResults: RuleParityResult[] = [];
  let totalCompared = 0;
  let totalSkipped = 0;

  for (const rule of input.rules) {
    // oxlint-disable-next-line no-await-in-loop -- Rules run sequentially so type-aware TS memory stays bounded.
    const result = await evaluateRuleCases(
      rule,
      input.casesByRule.get(rule.oxlintRuleId) ?? [],
      {
        ...(input.adapter.shouldSkipCase != null && {
          getSkipReason: input.adapter.shouldSkipCase,
        }),
        ...(input.oxlintBin != null && { oxlintBin: input.oxlintBin }),
        sourceRoot: input.sourceRoot,
        unsupportedOptionsCaptureFailures:
          input.unsupportedOptionsByRule.get(rule.oxlintRuleId) ?? 0,
      },
    );
    if (result == null) {
      continue;
    }
    ruleResults.push(result);
    totalCompared += result.comparedCount;
    totalSkipped += result.skippedCount;
  }

  return { ruleResults, totalCompared, totalSkipped };
};

const runPluginAdapter = async (input: {
  readonly adapter: PluginAdapter;
  readonly options: ParityRunOptions;
  readonly prepareSource: (
    entry: SourceEntry,
  ) => Promise<PreparedUpstreamSource>;
  readonly rules: readonly EnabledNativeRule[];
  readonly sourceEntry: SourceEntry;
}): Promise<{
  readonly coverage: PluginCoverage;
  readonly ruleResults: readonly RuleParityResult[];
}> => {
  const { adapter, options, rules } = input;
  options.onProgress?.(`[${adapter.id}] ensuring upstream source...`);
  const preparedSource = await input.prepareSource(input.sourceEntry);
  try {
    const { sourceRoot } = preparedSource;
    const targets = collectPluginFileTargets(
      rules,
      adapter.findTestFiles,
      sourceRoot,
    );
    options.onProgress?.(
      `[${adapter.id}] capturing ${String(targets.fileTargets.length)} test files for ${String(rules.length)} rules...`,
    );
    const fixturesRootDirectory =
      adapter.fixturesSubpath == null
        ? undefined
        : path.join(sourceRoot, adapter.fixturesSubpath);
    const captured = await captureFromFiles({
      adapter: adapter.id,
      files: targets.fileTargets,
      ...(fixturesRootDirectory != null && {
        fixturesRootDir: fixturesRootDirectory,
      }),
      sourceRoot,
    });
    const evaluated = await evaluateAdapterRules({
      adapter,
      casesByRule: Map.groupBy(captured.cases, (item) => item.rule),
      ...(options.oxlintBin != null && { oxlintBin: options.oxlintBin }),
      rules,
      sourceRoot,
      unsupportedOptionsByRule: countUnsupportedOptionsFailures(
        captured.failures,
        targets.fileToOxlintRule,
      ),
    });

    return {
      coverage: {
        captured: captured.cases.length,
        compared: evaluated.totalCompared,
        plugin: adapter.id,
        skipped: evaluated.totalSkipped,
      },
      ruleResults: evaluated.ruleResults,
    };
  } finally {
    await preparedSource.cleanup();
  }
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
): Promise<ParityRunOutput> => {
  const allRules = options.rules ?? loadEnabledNativeRules();
  const rulesByPlugin = Map.groupBy(allRules, (rule) => rule.plugin);
  const sourcesById = new Map(
    loadSourcesConfig().map((entry) => [entry.id, entry]),
  );
  const prepareSource =
    options.prepareSource ??
    (async (entry: SourceEntry) => prepareUpstreamSource(entry, false));

  const pluginCoverage: PluginCoverage[] = [];
  const ruleResults: RuleParityResult[] = [];

  for (const adapter of PLUGIN_ADAPTERS) {
    const rules = rulesByPlugin.get(adapter.id);
    if (rules == null) {
      continue;
    }
    const sourceEntry = getSourceEntry(sourcesById, adapter.id);
    // oxlint-disable-next-line no-await-in-loop -- Adapters run in deterministic design order.
    const result = await runPluginAdapter({
      adapter,
      options,
      prepareSource,
      rules,
      sourceEntry,
    });
    pluginCoverage.push(result.coverage);
    ruleResults.push(...result.ruleResults);
  }

  const evaluation = evaluateParityResults({
    acceptedDifferences:
      options.acceptedDifferences ?? loadAcceptedDifferences(),
    comparableRuleIds: allRules.map((rule) => rule.oxlintRuleId),
    pluginCoverage,
    ruleResults,
  });

  return { evaluation, pluginCoverage, ruleResults };
};
