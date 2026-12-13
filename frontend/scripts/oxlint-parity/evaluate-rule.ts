import { isTypeAwareEslintRule, runEslintOnGroup } from "./eslint-runner.ts";
import { buildFocusedCasesForRule } from "./focused-cases.ts";
import type { EnabledNativeRule } from "./oxlint-config.ts";
import {
  canonicalizeOptions,
  doesMatchConfiguredOptions,
} from "./oxlint-config.ts";
import { runOxlintOnGroup } from "./oxlint-runner.ts";
import type { SkipReasonLookup } from "./preflight-cases.ts";
import {
  deduplicateByPreference,
  filterComparableCases,
} from "./preflight-cases.ts";
import type {
  CapturedCase,
  EslintGroupCaseVerdict,
  NonEmptyCapturedCases,
  OxlintCaseOutcome,
  ParityFinding,
  RuleParityResult,
  UnsupportedOptionGroup,
} from "./types.ts";
import { isUsableVerdict } from "./types.ts";

const GROUP_CONCURRENCY = 6;
const UNSUPPORTED_SOURCE_TYPE_REASON =
  "Oxlint did not confirm a plain-JavaScript sourceType with the same ESLint verdict";

interface EvaluatedGroup {
  readonly comparedCount: number;
  readonly findings: readonly ParityFinding[];
  readonly matchingOptionComparedCount: number;
  readonly skippedCount: number;
  readonly sourceTypeSkipCount: number;
  readonly unsupportedGroup: UnsupportedOptionGroup | null;
}

type CaseComparisonOutcome =
  | { readonly status: "agree" }
  | { readonly status: "skip" }
  | { readonly finding: ParityFinding; readonly status: "finding" };

const buildGroupKey = (testCase: CapturedCase): string =>
  canonicalizeOptions([
    testCase.globals ?? null,
    testCase.options,
    testCase.settings ?? null,
  ]);

const groupCases = (
  cases: readonly CapturedCase[],
): readonly NonEmptyCapturedCases[] => {
  const groups = new Map<string, [CapturedCase, ...CapturedCase[]]>();
  for (const item of cases) {
    const key = buildGroupKey(item);
    const existing = groups.get(key);
    if (existing == null) {
      groups.set(key, [item]);
    } else {
      existing.push(item);
    }
  }
  return Array.from(groups, ([, value]) => value);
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

const classifyCaseComparison = (
  testCase: CapturedCase,
  verdicts: {
    readonly doesMatchConfig: boolean;
    readonly eslintVerdict: EslintGroupCaseVerdict | undefined;
    readonly oxlintVerdict: OxlintCaseOutcome["verdict"] | undefined;
    readonly ruleId: string;
  },
): CaseComparisonOutcome => {
  if (
    !isUsableVerdict(verdicts.eslintVerdict) ||
    !isUsableVerdict(verdicts.oxlintVerdict)
  ) {
    return { status: "skip" };
  }
  const shouldReport = testCase.kind === "invalid";
  if ((verdicts.eslintVerdict === "report") !== shouldReport) {
    return { status: "skip" };
  }
  if ((verdicts.oxlintVerdict === "report") === shouldReport) {
    return { status: "agree" };
  }
  return {
    finding: {
      caseHash: testCase.caseHash,
      code: testCase.code,
      ...(testCase.filename != null && { filename: testCase.filename }),
      kind: shouldReport ? "miss" : "false-positive",
      matchesConfigOptions: verdicts.doesMatchConfig,
      options: testCase.options,
      rule: verdicts.ruleId,
    },
    status: "finding",
  };
};

const tallyGroupCases = (
  cases: NonEmptyCapturedCases,
  results: {
    readonly doesMatchConfig: boolean;
    readonly eslintVerdicts: readonly EslintGroupCaseVerdict[];
    readonly oxlintOutcomes: readonly OxlintCaseOutcome[];
    readonly ruleId: string;
  },
): EvaluatedGroup => {
  const findings: ParityFinding[] = [];
  let agreeCount = 0;
  let skippedCount = 0;
  let sourceTypeSkipCount = 0;

  for (const [index, testCase] of cases.entries()) {
    const eslintVerdict = results.eslintVerdicts[index];
    if (eslintVerdict === "source-type-skip") {
      sourceTypeSkipCount += 1;
      skippedCount += 1;
      continue;
    }
    const outcome = classifyCaseComparison(testCase, {
      doesMatchConfig: results.doesMatchConfig,
      eslintVerdict,
      oxlintVerdict: results.oxlintOutcomes[index]?.verdict,
      ruleId: results.ruleId,
    });
    if (outcome.status === "skip") {
      skippedCount += 1;
    } else if (outcome.status === "agree") {
      agreeCount += 1;
    } else {
      findings.push(outcome.finding);
    }
  }

  const comparedCount = agreeCount + findings.length;
  return {
    comparedCount,
    findings,
    matchingOptionComparedCount: results.doesMatchConfig ? comparedCount : 0,
    skippedCount,
    sourceTypeSkipCount,
    unsupportedGroup: null,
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
  const [firstCase] = group;
  const doesMatchConfig = doesMatchConfiguredOptions(
    rule.configuredOptions,
    firstCase.options,
  );
  const oxlintResult = await runOxlintOnGroup({
    cases: group,
    defaultTs: rule.plugin === "typescript-eslint",
    eslintRuleId: rule.eslintRuleId,
    ...(context.oxlintBin != null && { oxlintBin: context.oxlintBin }),
    oxlintRuleId: rule.oxlintRuleId,
    typeAware: context.isTypeAware,
  });

  if (oxlintResult.status === "unsupported-option") {
    return {
      comparedCount: 0,
      findings: [],
      matchingOptionComparedCount: 0,
      skippedCount: 0,
      sourceTypeSkipCount: 0,
      unsupportedGroup: {
        caseCount: group.length,
        errorMessage: oxlintResult.errorMessage,
        matchesConfigOptions: doesMatchConfig,
        options: firstCase.options,
        rule: rule.oxlintRuleId,
      },
    };
  }

  const eslintVerdicts = await runEslintOnGroup({
    cases: group,
    eslintRuleId: rule.eslintRuleId,
    oxlintOutcomes: oxlintResult.outcomes,
    typeAware: context.isTypeAware,
  });

  return tallyGroupCases(group, {
    doesMatchConfig,
    eslintVerdicts,
    oxlintOutcomes: oxlintResult.outcomes,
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

  const isTypeAware = isTypeAwareEslintRule(rule.eslintRuleId);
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

  let comparedCount = 0;
  let matchingOptionComparedCount = 0;
  let { skippedCount } = filtered;
  let sourceTypeSkipCount = 0;
  for (const groupResult of groupResults) {
    comparedCount += groupResult.comparedCount;
    matchingOptionComparedCount += groupResult.matchingOptionComparedCount;
    skippedCount += groupResult.skippedCount;
    sourceTypeSkipCount += groupResult.sourceTypeSkipCount;
  }

  const unsupportedScopeSkips =
    sourceTypeSkipCount > 0
      ? [
          ...filtered.unsupportedScopeSkips,
          {
            caseCount: sourceTypeSkipCount,
            reason: UNSUPPORTED_SOURCE_TYPE_REASON,
            rule: rule.oxlintRuleId,
            scope: "sourceType" as const,
          },
        ]
      : filtered.unsupportedScopeSkips;

  return {
    comparedCount,
    eslintRuleId: rule.eslintRuleId,
    findings: groupResults.flatMap((groupResult) => groupResult.findings),
    matchingOptionComparedCount,
    oxlintRuleId: rule.oxlintRuleId,
    plugin: rule.plugin,
    skippedCount,
    unsupportedOptionGroups: groupResults
      .map((groupResult) => groupResult.unsupportedGroup)
      .filter((group) => group != null),
    unsupportedScopeSkips,
  };
};
