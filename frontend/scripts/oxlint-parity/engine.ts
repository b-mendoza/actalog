import { getAdapterById, PLUGIN_ADAPTERS } from "./adapters.ts";
import {
  evaluateParityResults,
  loadAcceptedDifferences,
} from "./comparator.ts";
import { evaluateRuleCases } from "./evaluate-rule.ts";
import { buildFocusedCasesForRule } from "./focused-cases.ts";
import type { EnabledNativeRule } from "./oxlint-config.ts";
import { loadEnabledNativeRules } from "./oxlint-config.ts";
import type { CaptureFileTarget } from "./recorder.ts";
import { captureFromFiles } from "./recorder.ts";
import { loadSourcesConfig, prepareUpstreamSource } from "./sources.ts";
import type {
  CapturedCase,
  CaptureFailure,
  ParityEvaluation,
  PluginAdapterId,
  PluginCoverage,
  RuleParityResult,
  SourceEntry,
} from "./types.ts";

export interface ParityRunOptions {
  readonly offline?: boolean;
  readonly onProgress?: (message: string) => void;
  readonly pluginFilter?: PluginAdapterId;
  readonly ruleFilter?: string;
}

export interface ParityRunOutput {
  readonly evaluation: ParityEvaluation;
  readonly pluginCoverage: readonly PluginCoverage[];
  readonly ruleResults: readonly RuleParityResult[];
}

interface PluginRunParameters {
  readonly options: ParityRunOptions;
  readonly pluginId: PluginAdapterId;
  readonly rules: readonly EnabledNativeRule[];
  readonly sourceEntry: SourceEntry;
}

const bucketCapturedCases = (
  cases: readonly CapturedCase[],
): Map<string, CapturedCase[]> => {
  const casesByRule = new Map<string, CapturedCase[]>();
  for (const item of cases) {
    let list = casesByRule.get(item.rule);
    if (list == null) {
      list = [];
      casesByRule.set(item.rule, list);
    }
    list.push(item);
  }
  return casesByRule;
};

const collectPluginFileTargets = (
  rules: readonly EnabledNativeRule[],
  findTestFiles: (sourceRoot: string, shortName: string) => string[],
  sourceRoot: string,
): {
  readonly fileTargets: readonly CaptureFileTarget[];
  readonly fileToOxlintRule: ReadonlyMap<string, string>;
  readonly rulesWithoutTests: ReadonlySet<string>;
} => {
  const fileTargets: CaptureFileTarget[] = [];
  const rulesWithoutTests = new Set<string>();
  const fileToOxlintRule = new Map<string, string>();

  for (const rule of rules) {
    const files = findTestFiles(sourceRoot, rule.shortName);
    if (files.length === 0) {
      rulesWithoutTests.add(rule.oxlintRuleId);
      continue;
    }
    for (const filePath of files) {
      fileTargets.push({ filePath, ruleName: rule.oxlintRuleId });
      fileToOxlintRule.set(filePath, rule.oxlintRuleId);
    }
  }

  return { fileTargets, fileToOxlintRule, rulesWithoutTests };
};

const createNotComparedRuleResult = (
  rule: EnabledNativeRule,
  pluginId: PluginAdapterId,
): RuleParityResult => ({
  agreeCount: 0,
  captureFailures: 0,
  eslintRuleId: rule.eslintRuleId,
  findings: [],
  matchingOptionComparedCount: 0,
  nativeOnly: false,
  notComparedReason: "no upstream RuleTester file found",
  oxlintRuleId: rule.oxlintRuleId,
  plugin: pluginId,
  skippedCount: 0,
  unsupportedOptionGroups: [],
});

const countFailuresByRule = (
  failures: readonly CaptureFailure[],
  fileToOxlintRule: ReadonlyMap<string, string>,
): {
  readonly failureCountByRule: ReadonlyMap<string, number>;
  readonly unsupportedOptionsCountByRule: ReadonlyMap<string, number>;
} => {
  const failureCountByRule = new Map<string, number>();
  const unsupportedOptionsCountByRule = new Map<string, number>();
  for (const failure of failures) {
    const ruleId = fileToOxlintRule.get(failure.filePath) ?? failure.ruleName;
    failureCountByRule.set(ruleId, (failureCountByRule.get(ruleId) ?? 0) + 1);
    if (failure.kind === "unsupported-options") {
      unsupportedOptionsCountByRule.set(
        ruleId,
        (unsupportedOptionsCountByRule.get(ruleId) ?? 0) + 1,
      );
    }
  }
  return { failureCountByRule, unsupportedOptionsCountByRule };
};

interface PluginRuleEvaluationInput {
  readonly casesByRule: ReadonlyMap<string, readonly CapturedCase[]>;
  readonly failureCountByRule: ReadonlyMap<string, number>;
  readonly getSkipReason?: (
    testCase: CapturedCase,
    sourceRoot: string,
  ) => string | null;
  readonly pluginId: PluginAdapterId;
  readonly rules: readonly EnabledNativeRule[];
  readonly rulesWithoutTests: ReadonlySet<string>;
  readonly sourceRoot: string;
  readonly unsupportedOptionsCountByRule: ReadonlyMap<string, number>;
}

const evaluateSinglePluginRule = async (
  rule: EnabledNativeRule,
  input: PluginRuleEvaluationInput,
): Promise<RuleParityResult> => {
  if (
    input.rulesWithoutTests.has(rule.oxlintRuleId) &&
    buildFocusedCasesForRule(rule).length === 0
  ) {
    return createNotComparedRuleResult(rule, input.pluginId);
  }
  const ruleCases = input.casesByRule.get(rule.oxlintRuleId) ?? [];
  const ruleFailures = input.failureCountByRule.get(rule.oxlintRuleId) ?? 0;
  const unsupportedOptionsFailures =
    input.unsupportedOptionsCountByRule.get(rule.oxlintRuleId) ?? 0;
  return evaluateRuleCases(rule, ruleCases, {
    captureFailures: ruleFailures,
    ...(input.getSkipReason != null && {
      getSkipReason: input.getSkipReason,
    }),
    sourceRoot: input.sourceRoot,
    ...(unsupportedOptionsFailures > 0 && {
      unsupportedOptionsCaptureFailures: unsupportedOptionsFailures,
    }),
  });
};

const evaluatePluginRules = async (
  input: PluginRuleEvaluationInput,
): Promise<{
  readonly ruleResults: readonly RuleParityResult[];
  readonly totalCompared: number;
  readonly totalSkipped: number;
}> => {
  const ruleResults: RuleParityResult[] = [];
  let totalCompared = 0;
  let totalSkipped = 0;

  for (const rule of input.rules) {
    // oxlint-disable-next-line no-await-in-loop -- Rules run sequentially so type-aware TS memory stays bounded.
    const result = await evaluateSinglePluginRule(rule, input);
    ruleResults.push(result);
    totalCompared += result.agreeCount + result.findings.length;
    totalSkipped += result.skippedCount;
  }

  return { ruleResults, totalCompared, totalSkipped };
};

const runPluginAdapter = async ({
  options,
  pluginId,
  rules,
  sourceEntry,
}: PluginRunParameters): Promise<{
  readonly coverage: PluginCoverage;
  readonly ruleResults: readonly RuleParityResult[];
}> => {
  const adapter = getAdapterById(pluginId);
  if (adapter == null) {
    throw new Error(`Unknown plugin adapter: ${pluginId}`);
  }

  options.onProgress?.(`[${pluginId}] ensuring upstream source...`);
  const preparedSource = await prepareUpstreamSource(
    sourceEntry,
    options.offline === true,
  );
  try {
    const { sourceRoot } = preparedSource;
    const targets = collectPluginFileTargets(
      rules,
      adapter.findTestFiles,
      sourceRoot,
    );

    options.onProgress?.(
      `[${pluginId}] capturing ${String(targets.fileTargets.length)} test files for ${String(rules.length)} rules...`,
    );
    const fixturesRootDirectory = adapter.getFixturesRootDir?.(sourceRoot);
    const captured = await captureFromFiles({
      adapter: pluginId,
      files: targets.fileTargets,
      ...(fixturesRootDirectory != null && {
        fixturesRootDir: fixturesRootDirectory,
      }),
      sourceRoot,
    });

    const failureCounts = countFailuresByRule(
      captured.failures,
      targets.fileToOxlintRule,
    );
    const evaluated = await evaluatePluginRules({
      casesByRule: bucketCapturedCases(captured.cases),
      failureCountByRule: failureCounts.failureCountByRule,
      ...(adapter.shouldSkipCase != null && {
        getSkipReason: adapter.shouldSkipCase,
      }),
      pluginId,
      rules,
      rulesWithoutTests: targets.rulesWithoutTests,
      sourceRoot,
      unsupportedOptionsCountByRule:
        failureCounts.unsupportedOptionsCountByRule,
    });

    return {
      coverage: {
        captured: captured.cases.length,
        compared: evaluated.totalCompared,
        failures: captured.failures.length,
        plugin: pluginId,
        skipped: evaluated.totalSkipped,
      },
      ruleResults: evaluated.ruleResults,
    };
  } finally {
    await preparedSource.cleanup();
  }
};

const createNativeOnlyResults = (
  allRules: readonly EnabledNativeRule[],
): RuleParityResult[] =>
  allRules
    .filter((item) => item.nativeOnly)
    .map((rule) => ({
      agreeCount: 0,
      captureFailures: 0,
      eslintRuleId: null,
      findings: [],
      matchingOptionComparedCount: 0,
      nativeOnly: true,
      notComparedReason: "native-only, not comparable",
      oxlintRuleId: rule.oxlintRuleId,
      plugin: "native-only" as const,
      skippedCount: 0,
      unsupportedOptionGroups: [],
    }));

const selectActiveAdapters = (
  allRules: readonly EnabledNativeRule[],
  pluginFilter?: PluginAdapterId,
): ReadonlyArray<{
  readonly pluginId: PluginAdapterId;
  readonly rules: readonly EnabledNativeRule[];
}> => {
  const active: Array<{
    readonly pluginId: PluginAdapterId;
    readonly rules: readonly EnabledNativeRule[];
  }> = [];
  for (const adapter of PLUGIN_ADAPTERS) {
    if (pluginFilter != null && adapter.id !== pluginFilter) {
      continue;
    }
    const rules = allRules.filter((rule) => rule.plugin === adapter.id);
    if (rules.length > 0) {
      active.push({ pluginId: adapter.id, rules });
    }
  }
  return active;
};

export const runParityHarness = async (
  options: ParityRunOptions = {},
): Promise<ParityRunOutput> => {
  const allRules = loadEnabledNativeRules().filter(
    (rule) =>
      options.ruleFilter == null || rule.oxlintRuleId === options.ruleFilter,
  );
  const sourcesById = new Map(
    loadSourcesConfig().map((entry) => [entry.id, entry]),
  );

  const pluginCoverage: PluginCoverage[] = [];
  const ruleResults: RuleParityResult[] = [];
  const activeAdapters = selectActiveAdapters(allRules, options.pluginFilter);

  for (const { pluginId, rules } of activeAdapters) {
    const sourceEntry = sourcesById.get(pluginId);
    if (sourceEntry == null) {
      throw new Error(`Missing sources.json entry for plugin ${pluginId}`);
    }
    // oxlint-disable-next-line no-await-in-loop -- Adapters run in deterministic design order.
    const result = await runPluginAdapter({
      options,
      pluginId,
      rules,
      sourceEntry,
    });
    pluginCoverage.push(result.coverage);
    ruleResults.push(...result.ruleResults);
  }

  if (options.pluginFilter == null) {
    ruleResults.push(...createNativeOnlyResults(allRules));
  }

  const evaluation = evaluateParityResults({
    acceptedDifferences: loadAcceptedDifferences(),
    pluginCoverage,
    ...(options.pluginFilter != null && { pluginFilter: options.pluginFilter }),
    ...(options.ruleFilter != null && { ruleFilter: options.ruleFilter }),
    ruleResults,
  });

  return { evaluation, pluginCoverage, ruleResults };
};
