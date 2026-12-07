import path from "node:path";

import type { EslintGroupResult } from "./eslint-runner.ts";
import {
  isTypeAwareEslintRule,
  reconcileCaseEditions,
  runEslintOnGroup,
} from "./eslint-runner.ts";
import { buildFocusedCasesForRule } from "./focused-cases.ts";
import type { EnabledNativeRule } from "./oxlint-config.ts";
import {
  canonicalizeOptions,
  doesMatchConfiguredOptions,
} from "./oxlint-config.ts";
import type { OxlintGroupResult } from "./oxlint-runner.ts";
import { runOxlintOnGroup } from "./oxlint-runner.ts";
import {
  appendSourceTypeScopeSkip,
  filterReplayScopeCases,
  getReplayScopeSkip,
  summarizeUnsupportedScopeSkips,
} from "./replay-scope.ts";
import type {
  CapturedCase,
  ParityFinding,
  RuleParityResult,
  UnsupportedOptionGroup,
  UnsupportedScopeSkip,
} from "./types.ts";

const GROUP_CONCURRENCY = 6;
const UNSUPPORTED_GLOBAL_RETURN_REASON =
  "Oxlint does not support ecmaFeatures.globalReturn";
const FRONTEND_DIRECTORY = path.resolve(import.meta.dirname, "../..");
const DEFAULT_TYPE_ROOTS = [
  path.join(FRONTEND_DIRECTORY, "node_modules/@types"),
];

const DEFAULT_TSCONFIG_BASE = JSON.stringify({
  compilerOptions: {
    esModuleInterop: true,
    experimentalDecorators: true,
    jsx: "preserve",
    lib: ["es2015", "es2017", "esnext", "dom"],
    module: "commonjs",
    noEmit: true,
    skipLibCheck: true,
    strict: true,
    target: "es2022",
    typeRoots: DEFAULT_TYPE_ROOTS,
  },
});

interface CaseGroup {
  readonly cases: CapturedCase[];
  readonly globals?: Record<string, unknown>;
  readonly options: readonly unknown[];
  readonly settings?: Record<string, unknown>;
}

interface EvaluatedGroup {
  readonly agreeCount: number;
  readonly findings: readonly ParityFinding[];
  readonly matchingOptionComparedCount: number;
  readonly skippedCount: number;
  readonly sourceTypeSkipCount: number;
  readonly unsupportedGroup: UnsupportedOptionGroup | null;
}

const buildGroupKey = (testCase: CapturedCase): string =>
  canonicalizeOptions([
    testCase.globals ?? null,
    testCase.options,
    testCase.settings ?? null,
  ]);

const groupCases = (cases: readonly CapturedCase[]): readonly CaseGroup[] => {
  const groups = new Map<string, CaseGroup>();
  for (const testCase of cases) {
    const key = buildGroupKey(testCase);
    let group = groups.get(key);
    if (group == null) {
      group = {
        cases: [],
        ...(testCase.globals != null && { globals: testCase.globals }),
        options: testCase.options,
        ...(testCase.settings != null && { settings: testCase.settings }),
      };
      groups.set(key, group);
    }
    group.cases.push(testCase);
  }
  return Array.from(groups, ([, group]) => group);
};

const runWithConcurrency = async <
  TInput extends object,
  TOutput extends object,
>(
  items: readonly TInput[],
  limit: number,
  worker: (item: TInput) => Promise<TOutput>,
): Promise<TOutput[]> => {
  const results = Array.from<TOutput>({ length: items.length });
  let nextIndex = 0;

  const runWorker = async (): Promise<void> => {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      const item = items[currentIndex];
      if (item !== undefined) {
        // oxlint-disable-next-line no-await-in-loop -- Worker pool intentionally processes queued items sequentially per worker slot.
        results[currentIndex] = await worker(item);
      }
    }
  };

  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => runWorker(),
  );
  await Promise.all(workers);
  return results;
};

type CaseComparisonOutcome =
  | { readonly status: "agree" }
  | { readonly status: "skip" }
  | { readonly finding: ParityFinding; readonly status: "finding" };

const buildFinding = (
  testCase: CapturedCase,
  kind: "miss" | "false-positive",
  meta: { readonly doesMatchConfig: boolean; readonly ruleId: string },
): ParityFinding => ({
  caseHash: testCase.caseHash,
  code: testCase.code,
  ...(testCase.filename != null && { filename: testCase.filename }),
  kind,
  matchesConfigOptions: meta.doesMatchConfig,
  options: testCase.options,
  rule: meta.ruleId,
});

const compareCaseOutcome = (
  testCase: CapturedCase,
  verdicts: {
    readonly doesMatchConfig: boolean;
    readonly hasEslintReport: boolean;
    readonly hasOxlintReport: boolean;
    readonly ruleId: string;
  },
): CaseComparisonOutcome => {
  const isEslintAligned =
    testCase.kind === "invalid"
      ? verdicts.hasEslintReport
      : !verdicts.hasEslintReport;
  if (!isEslintAligned) {
    return { status: "skip" };
  }
  if (testCase.kind === "invalid" && !verdicts.hasOxlintReport) {
    return {
      finding: buildFinding(testCase, "miss", verdicts),
      status: "finding",
    };
  }
  if (testCase.kind === "valid" && verdicts.hasOxlintReport) {
    return {
      finding: buildFinding(testCase, "false-positive", verdicts),
      status: "finding",
    };
  }
  return { status: "agree" };
};

const isSkippedGroupCase = (
  hash: string,
  results: {
    readonly eslintResult: EslintGroupResult;
    readonly oxlintResult: OxlintGroupResult;
  },
): boolean =>
  results.eslintResult.configErrorHashes.has(hash) ||
  results.eslintResult.parseErrorHashes.has(hash) ||
  results.eslintResult.sourceTypeSkipHashes.has(hash) ||
  results.oxlintResult.parseErrorHashes.has(hash);

const tallyGroupCases = (
  cases: readonly CapturedCase[],
  results: {
    readonly doesMatchConfig: boolean;
    readonly eslintResult: EslintGroupResult;
    readonly oxlintResult: OxlintGroupResult;
    readonly ruleId: string;
  },
): EvaluatedGroup => {
  const findings: ParityFinding[] = [];
  let agreeCount = 0;
  let skippedCount = 0;

  for (const testCase of cases) {
    const hash = testCase.caseHash;
    if (isSkippedGroupCase(hash, results)) {
      skippedCount += 1;
      continue;
    }

    const outcome = compareCaseOutcome(testCase, {
      doesMatchConfig: results.doesMatchConfig,
      hasEslintReport: results.eslintResult.reportedHashes.has(hash),
      hasOxlintReport: results.oxlintResult.reportedHashes.has(hash),
      ruleId: results.ruleId,
    });
    if (outcome.status === "skip") {
      skippedCount += 1;
    } else if (outcome.status === "finding") {
      findings.push(outcome.finding);
    } else {
      agreeCount += 1;
    }
  }

  return {
    agreeCount,
    findings,
    matchingOptionComparedCount: results.doesMatchConfig
      ? agreeCount + findings.length
      : 0,
    skippedCount,
    sourceTypeSkipCount: results.eslintResult.sourceTypeSkipHashes.size,
    unsupportedGroup: null,
  };
};

const handleNonOkOxlintResult = (
  oxlintResult: OxlintGroupResult,
  meta: {
    readonly doesMatchConfig: boolean;
    readonly group: CaseGroup;
    readonly ruleId: string;
  },
): EvaluatedGroup => {
  if (oxlintResult.status === "error") {
    const detail = oxlintResult.errorMessage?.trim() ?? "";
    const message =
      detail.length > 0 ? detail : "Oxlint exited without JSON output";
    throw new Error(`Oxlint runner failed for ${meta.ruleId}: ${message}`);
  }

  return {
    agreeCount: 0,
    findings: [],
    matchingOptionComparedCount: 0,
    skippedCount: 0,
    sourceTypeSkipCount: 0,
    unsupportedGroup: {
      caseCount: meta.group.cases.length,
      errorMessage: oxlintResult.errorMessage ?? "Oxlint config error",
      matchesConfigOptions: meta.doesMatchConfig,
      options: meta.group.options,
      rule: meta.ruleId,
    },
  };
};

const evaluateCaseGroup = async (
  rule: EnabledNativeRule,
  group: CaseGroup,
  isTypeAware: boolean,
): Promise<EvaluatedGroup> => {
  const doesMatchConfig = doesMatchConfiguredOptions(
    rule.configuredOptions,
    group.options,
  );
  const eslintRuleId = rule.eslintRuleId ?? rule.oxlintRuleId;

  const oxlintResult = await runOxlintOnGroup({
    cases: group.cases,
    defaultTs: rule.plugin === "typescript-eslint",
    eslintRuleId,
    ...(isTypeAware && { fixtureTsconfigBase: DEFAULT_TSCONFIG_BASE }),
    ...(group.globals != null && { globals: group.globals }),
    options: group.options,
    oxlintRuleId: rule.oxlintRuleId,
    ...(group.settings != null && { settings: group.settings }),
    typeAware: isTypeAware,
  });

  if (oxlintResult.status !== "ok") {
    return handleNonOkOxlintResult(oxlintResult, {
      doesMatchConfig,
      group,
      ruleId: rule.oxlintRuleId,
    });
  }

  const eslintResult = await runEslintOnGroup({
    cases: group.cases,
    eslintRuleId,
    ...(isTypeAware && { fixtureTsconfigBase: DEFAULT_TSCONFIG_BASE }),
    observedSourceModes: oxlintResult.observedSourceModes,
    options: group.options,
    oxlintParseErrorHashes: oxlintResult.parseErrorHashes,
    typeAware: isTypeAware,
  });

  return tallyGroupCases(group.cases, {
    doesMatchConfig,
    eslintResult,
    oxlintResult,
    ruleId: rule.oxlintRuleId,
  });
};

const deduplicateRuleCases = (
  rawCases: readonly CapturedCase[],
  getKey: (testCase: CapturedCase) => string = (testCase) => testCase.caseHash,
): readonly CapturedCase[] => {
  const deduped = new Map<string, CapturedCase>();
  for (const item of rawCases) {
    const key = getKey(item);
    const existing = deduped.get(key);
    if (
      existing == null ||
      (existing.hasCustomParser && !item.hasCustomParser)
    ) {
      deduped.set(key, item);
    }
  }
  return Array.from(deduped, ([, testCase]) => testCase);
};

interface CaseReplayOptions {
  readonly eslintRuleId: string;
  readonly getSkipReason?: (
    testCase: CapturedCase,
    sourceRoot: string,
  ) => string | null;
  readonly isTypeAware: boolean;
  readonly ruleId: string;
  readonly sourceRoot: string;
  readonly unsupportedOptionsCaptureFailures: number;
}

const getOtherSkip = (
  testCase: CapturedCase,
  options: CaseReplayOptions,
): "globalReturn" | "other" | null => {
  if (
    testCase.hasCustomParser ||
    options.getSkipReason?.(testCase, options.sourceRoot) != null
  ) {
    return "other";
  }
  return testCase.globalReturn === true ? "globalReturn" : null;
};

const filterComparableCases = (
  rawCases: readonly CapturedCase[],
  options: CaseReplayOptions,
): {
  readonly comparableCases: readonly CapturedCase[];
  readonly skippedCount: number;
  readonly unsupportedScopeSkips: readonly UnsupportedScopeSkip[];
} => {
  // Keep distinct editions until each verdict is known. Findings keep the stable approval hash.
  const editionCases = deduplicateRuleCases(
    rawCases,
    (item) =>
      `${item.caseHash}:${String(item.ecmaVersion)}:${String(item.parserEcmaVersion)}`,
  );
  const editions = reconcileCaseEditions(editionCases, {
    eslintRuleId: options.eslintRuleId,
    isTypeAware: options.isTypeAware,
    shouldSkipEditionCheck: (item) =>
      getOtherSkip(item, options) != null || getReplayScopeSkip(item) != null,
  });
  const cases = deduplicateRuleCases(editions.candidates);
  const eligible: CapturedCase[] = [];
  let globalReturnSkipCount = 0;
  for (const item of cases) {
    const skip = getOtherSkip(item, options);
    if (skip === "globalReturn") {
      globalReturnSkipCount += 1;
    } else if (skip == null) {
      eligible.push(item);
    }
  }
  const { comparableCases, skips } = filterReplayScopeCases(
    eligible,
    options.ruleId,
  );
  const preEditionSkips: UnsupportedScopeSkip[] = [...skips];
  if (globalReturnSkipCount > 0) {
    preEditionSkips.unshift({
      caseCount: globalReturnSkipCount,
      reason: UNSUPPORTED_GLOBAL_RETURN_REASON,
      rule: options.ruleId,
      scope: "globalReturn",
    });
  }
  return {
    comparableCases,
    skippedCount: editions.skippedCount + cases.length - comparableCases.length,
    unsupportedScopeSkips: summarizeUnsupportedScopeSkips(
      options,
      editions.editionSkipCounts,
      preEditionSkips,
    ),
  };
};

export const evaluateRuleCases = async (
  rule: EnabledNativeRule,
  rawCases: readonly CapturedCase[],
  meta: {
    readonly captureFailures: number;
    readonly getSkipReason?: (
      testCase: CapturedCase,
      sourceRoot: string,
    ) => string | null;
    readonly sourceRoot: string;
    readonly unsupportedOptionsCaptureFailures?: number;
  },
): Promise<RuleParityResult> => {
  const eslintRuleId = rule.eslintRuleId ?? rule.oxlintRuleId;
  const isTypeAware = isTypeAwareEslintRule(eslintRuleId);
  const filtered = filterComparableCases(rawCases, {
    eslintRuleId,
    ...(meta.getSkipReason != null && { getSkipReason: meta.getSkipReason }),
    isTypeAware,
    ruleId: rule.oxlintRuleId,
    sourceRoot: meta.sourceRoot,
    unsupportedOptionsCaptureFailures:
      meta.unsupportedOptionsCaptureFailures ?? 0,
  });
  const groups = groupCases(
    deduplicateRuleCases([
      ...filtered.comparableCases,
      ...buildFocusedCasesForRule(rule),
    ]),
  );
  const groupResults = await runWithConcurrency(
    groups,
    isTypeAware ? 1 : GROUP_CONCURRENCY,
    async (group) => evaluateCaseGroup(rule, group, isTypeAware),
  );
  let agreeCount = 0;
  let matchingOptionComparedCount = 0;
  let { skippedCount } = filtered;
  let sourceTypeSkipCount = 0;
  const findings: ParityFinding[] = [];
  const unsupportedOptionGroups: UnsupportedOptionGroup[] = [];
  for (const groupResult of groupResults) {
    agreeCount += groupResult.agreeCount;
    matchingOptionComparedCount += groupResult.matchingOptionComparedCount;
    skippedCount += groupResult.skippedCount;
    sourceTypeSkipCount += groupResult.sourceTypeSkipCount;
    findings.push(...groupResult.findings);
    if (groupResult.unsupportedGroup != null) {
      unsupportedOptionGroups.push(groupResult.unsupportedGroup);
    }
  }
  return {
    agreeCount,
    captureFailures: meta.captureFailures,
    eslintRuleId: rule.eslintRuleId,
    findings,
    matchingOptionComparedCount,
    nativeOnly: false,
    oxlintRuleId: rule.oxlintRuleId,
    plugin: rule.plugin,
    skippedCount,
    unsupportedOptionGroups,
    unsupportedScopeSkips: appendSourceTypeScopeSkip(
      filtered.unsupportedScopeSkips,
      rule.oxlintRuleId,
      sourceTypeSkipCount,
    ),
  };
};
