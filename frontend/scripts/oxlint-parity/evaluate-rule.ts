import { canonicalizeOptions } from "./case-identity.ts";
import type { ParityFinding } from "./comparator.ts";
import { canCompareCase } from "./comparator.ts";
import {
  getRulePluginMap,
  isTypeAwareEslintRule,
  runPlainReplay,
} from "./eslint-runner.ts";
import { runTypeAwareEslintGroup } from "./eslint-type-aware.ts";
import type { EnabledNativeRule } from "./oxlint-config.ts";
import { runOxlintOnGroup } from "./oxlint-runner.ts";
import { selectReplayCases } from "./preflight-cases.ts";
import type {
  CapturedCase,
  EslintCaseVerdict,
  NonEmptyCapturedCases,
  OxlintCaseOutcome,
} from "./types.ts";

const GROUP_CONCURRENCY = 6;

interface ReplayResult {
  readonly covered: boolean;
  readonly findings: readonly ParityFinding[];
}

interface ComparisonContext {
  readonly matchesConfigOptions: boolean;
  readonly outcomes: readonly OxlintCaseOutcome[];
  readonly typedVerdicts: readonly EslintCaseVerdict[] | undefined;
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

const compareGroup = (
  group: NonEmptyCapturedCases,
  rule: EnabledNativeRule,
  context: ComparisonContext,
): ReplayResult => {
  let isCovered = false;
  const findings: ParityFinding[] = [];

  for (const [index, testCase] of group.entries()) {
    const outcome = context.outcomes[index];
    const oxlintVerdict = outcome?.verdict;
    const eslintVerdict =
      context.typedVerdicts == null
        ? runPlainReplay(
            rule.eslintRuleId,
            testCase,
            outcome?.observedSourceMode,
          )
        : context.typedVerdicts[index];

    if (!canCompareCase(testCase, eslintVerdict, oxlintVerdict)) {
      continue;
    }

    isCovered ||= context.matchesConfigOptions;
    if (eslintVerdict !== oxlintVerdict) {
      findings.push({
        matchesConfigOptions: context.matchesConfigOptions,
        testCase,
      });
    }
  }

  return { covered: isCovered, findings };
};

const evaluateCaseGroup = async (
  rule: EnabledNativeRule,
  group: NonEmptyCapturedCases,
  context: {
    readonly isTypeAware: boolean;
    readonly oxlintBin: string | undefined;
  },
): Promise<ReplayResult> => {
  const outcomes = await runOxlintOnGroup({
    cases: group,
    eslintRuleId: rule.eslintRuleId,
    ...(context.oxlintBin != null && { oxlintBin: context.oxlintBin }),
    typeAware: context.isTypeAware,
  });

  if (outcomes == null) {
    return { covered: false, findings: [] };
  }

  const typedVerdicts = context.isTypeAware
    ? await runTypeAwareEslintGroup({
        cases: group,
        eslintRuleId: rule.eslintRuleId,
        plugins: getRulePluginMap(rule.eslintRuleId),
      })
    : undefined;

  return compareGroup(group, rule, {
    matchesConfigOptions: rule.configuredOptions.has(
      canonicalizeOptions(group[0].options),
    ),
    outcomes,
    typedVerdicts,
  });
};

export const evaluateRuleCases = async (
  rule: EnabledNativeRule,
  rawCases: readonly CapturedCase[],
  oxlintBin?: string,
): Promise<ReplayResult> => {
  const isTypeAware = isTypeAwareEslintRule(rule.eslintRuleId);
  const groups = groupCases(selectReplayCases(rule, rawCases, isTypeAware));
  const results = Array.from<ReplayResult>({ length: groups.length });
  let nextIndex = 0;

  const runWorker = async (): Promise<void> => {
    while (nextIndex < groups.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      const group = groups[currentIndex];
      if (group != null) {
        // oxlint-disable-next-line no-await-in-loop -- Worker pool intentionally processes queued groups sequentially per worker slot.
        results[currentIndex] = await evaluateCaseGroup(rule, group, {
          isTypeAware,
          oxlintBin,
        });
      }
    }
  };

  const workerCount = Math.min(
    groups.length,
    isTypeAware ? 1 : GROUP_CONCURRENCY,
  );
  await Promise.all(Array.from({ length: workerCount }, runWorker));

  return {
    covered: results.some((result) => result.covered),
    findings: results.flatMap((result) => result.findings),
  };
};
