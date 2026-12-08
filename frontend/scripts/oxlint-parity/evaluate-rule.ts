import path from "node:path";

import type { EslintGroupResult } from "./eslint-runner.ts";
import { isTypeAwareEslintRule, runEslintOnGroup } from "./eslint-runner.ts";
import { buildFocusedCasesForRule } from "./focused-cases.ts";
import type { EnabledNativeRule } from "./oxlint-config.ts";
import {
  canonicalizeOptions,
  doesMatchConfiguredOptions,
} from "./oxlint-config.ts";
import type { OxlintGroupResult } from "./oxlint-runner.ts";
import { runOxlintOnGroup } from "./oxlint-runner.ts";
import type { SkipReasonLookup } from "./preflight-cases.ts";
import {
  deduplicateByPreference,
  filterComparableCases,
} from "./preflight-cases.ts";
import { appendSourceTypeScopeSkip } from "./replay-scope.ts";
import type {
  CapturedCase,
  NonEmptyCapturedCases,
  ParityFinding,
  RuleParityResult,
  UnsupportedOptionGroup,
} from "./types.ts";

const GROUP_CONCURRENCY = 6;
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

const groupCases = (
  cases: readonly CapturedCase[],
): readonly NonEmptyCapturedCases[] => {
  const groups: NonEmptyCapturedCases[] = [];
  for (const items of Map.groupBy(cases, buildGroupKey).values()) {
    const [first, ...rest] = items;
    if (first != null) {
      groups.push([first, ...rest]);
    }
  }
  return groups;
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
    readonly group: NonEmptyCapturedCases;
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
      caseCount: meta.group.length,
      errorMessage: oxlintResult.errorMessage ?? "Oxlint config error",
      matchesConfigOptions: meta.doesMatchConfig,
      options: meta.group[0].options,
      rule: meta.ruleId,
    },
  };
};

const evaluateCaseGroup = async (
  rule: EnabledNativeRule,
  group: NonEmptyCapturedCases,
  context: {
    readonly isTypeAware: boolean;
    readonly oxlintBin: string | undefined;
  },
): Promise<EvaluatedGroup> => {
  const doesMatchConfig = doesMatchConfiguredOptions(
    rule.configuredOptions,
    group[0].options,
  );
  const { isTypeAware, oxlintBin } = context;
  const { eslintRuleId } = rule;

  const oxlintResult = await runOxlintOnGroup({
    cases: group,
    defaultTs: rule.plugin === "typescript-eslint",
    eslintRuleId,
    ...(isTypeAware && { fixtureTsconfigBase: DEFAULT_TSCONFIG_BASE }),
    ...(oxlintBin != null && { oxlintBin }),
    oxlintRuleId: rule.oxlintRuleId,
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
    cases: group,
    eslintRuleId,
    ...(isTypeAware && { fixtureTsconfigBase: DEFAULT_TSCONFIG_BASE }),
    observedSourceModes: oxlintResult.observedSourceModes,
    oxlintParseErrorHashes: oxlintResult.parseErrorHashes,
    typeAware: isTypeAware,
  });

  return tallyGroupCases(group, {
    doesMatchConfig,
    eslintResult,
    oxlintResult,
    ruleId: rule.oxlintRuleId,
  });
};

export const evaluateRuleCases = async (
  rule: EnabledNativeRule,
  rawCases: readonly CapturedCase[],
  meta: {
    readonly getSkipReason?: SkipReasonLookup;
    readonly oxlintBin?: string;
    readonly sourceRoot: string;
    readonly unsupportedOptionsCaptureFailures: number;
  },
): Promise<RuleParityResult | null> => {
  const focusedCases = buildFocusedCasesForRule(rule);
  if (
    meta.unsupportedOptionsCaptureFailures === 0 &&
    rawCases.length + focusedCases.length === 0
  ) {
    return null;
  }
  const { eslintRuleId } = rule;
  const isTypeAware = isTypeAwareEslintRule(eslintRuleId);
  const filtered = filterComparableCases(rawCases, {
    ...meta,
    eslintRuleId: rule.eslintRuleId,
    isTypeAware,
    ruleId: rule.oxlintRuleId,
  });
  const groups = groupCases(
    deduplicateByPreference(
      [...filtered.comparableCases, ...focusedCases],
      (item) => item.caseHash,
      (item) => item.hasCustomParser,
    ),
  );
  const groupResults = await runWithConcurrency(
    groups,
    isTypeAware ? 1 : GROUP_CONCURRENCY,
    async (group) =>
      evaluateCaseGroup(rule, group, {
        isTypeAware,
        oxlintBin: meta.oxlintBin,
      }),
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
    comparedCount: agreeCount + findings.length,
    eslintRuleId: rule.eslintRuleId,
    findings,
    matchingOptionComparedCount,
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
