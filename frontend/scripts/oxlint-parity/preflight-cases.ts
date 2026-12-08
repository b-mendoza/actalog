import { doesMatchLatestEslintEdition } from "./eslint-runner.ts";
import { hasMixedCaseKnownExtension } from "./replay-scope.ts";
import type { CapturedCase, UnsupportedScopeSkip } from "./types.ts";
import { UNSUPPORTED_OPTIONS_CAPTURE_REASON } from "./types.ts";

const UNSUPPORTED_GLOBAL_RETURN_REASON =
  "Oxlint does not support ecmaFeatures.globalReturn";
const UNSUPPORTED_FILENAME_REASON =
  "Oxlint directory selection ignores mixed-case fixture extensions";

export type SkipReasonLookup = (
  testCase: CapturedCase,
  sourceRoot: string,
) => string | null;

interface CaseReplayOptions {
  readonly eslintRuleId: string;
  readonly getSkipReason?: SkipReasonLookup;
  readonly isTypeAware: boolean;
  readonly ruleId: string;
  readonly sourceRoot: string;
  readonly unsupportedOptionsCaptureFailures: number;
}

type PreflightSkipKind = "other" | "globalReturn" | "filename";

interface PreflightCandidate {
  readonly skip: PreflightSkipKind | null;
  readonly testCase: CapturedCase;
}

export const deduplicateByPreference = <TItem extends object>(
  items: readonly TItem[],
  getKey: (item: TItem) => string,
  hasCustomParser: (item: TItem) => boolean,
): readonly TItem[] => {
  const deduped = new Map<string, TItem>();
  for (const item of items) {
    const key = getKey(item);
    const existing = deduped.get(key);
    if (
      existing == null ||
      (hasCustomParser(existing) && !hasCustomParser(item))
    ) {
      deduped.set(key, item);
    }
  }
  return Array.from(deduped, ([, value]) => value);
};

const getPreflightSkip = (
  testCase: CapturedCase,
  options: CaseReplayOptions,
): PreflightSkipKind | null => {
  if (
    testCase.hasCustomParser ||
    options.getSkipReason?.(testCase, options.sourceRoot) != null
  ) {
    return "other";
  }
  if (testCase.globalReturn === true) {
    return "globalReturn";
  }
  return hasMixedCaseKnownExtension(testCase.filename) ? "filename" : null;
};

const formatEditionSkipKey = (
  ecmaVersion: number | undefined,
  parserEcmaVersion: CapturedCase["parserEcmaVersion"],
): string => {
  if (parserEcmaVersion == null) {
    return String(ecmaVersion);
  }
  const languageLabel = ecmaVersion == null ? "latest" : String(ecmaVersion);
  return `${languageLabel} (parser ${String(parserEcmaVersion)})`;
};

const collectEditionCandidates = (
  editionCases: readonly CapturedCase[],
  options: CaseReplayOptions,
): {
  readonly candidates: readonly PreflightCandidate[];
  readonly editionSkipCounts: ReadonlyMap<string, number>;
  readonly editionSkippedCount: number;
} => {
  const candidates: PreflightCandidate[] = [];
  const editionSkipCounts = new Map<string, number>();
  let editionSkippedCount = 0;

  for (const item of editionCases) {
    const skip = getPreflightSkip(item, options);
    const hasEdition =
      item.ecmaVersion != null || item.parserEcmaVersion != null;
    if (skip != null || !hasEdition) {
      candidates.push({ skip, testCase: item });
      continue;
    }
    if (
      options.isTypeAware ||
      !doesMatchLatestEslintEdition(options.eslintRuleId, item)
    ) {
      const editionKey = formatEditionSkipKey(
        item.ecmaVersion,
        item.parserEcmaVersion,
      );
      editionSkipCounts.set(
        editionKey,
        (editionSkipCounts.get(editionKey) ?? 0) + 1,
      );
      editionSkippedCount += 1;
      continue;
    }
    candidates.push({
      skip: null,
      testCase: {
        ...item,
        ecmaVersion: undefined,
        parserEcmaVersion: undefined,
      },
    });
  }

  return { candidates, editionSkipCounts, editionSkippedCount };
};

const buildPreflightScopeSkips = (
  options: CaseReplayOptions,
  counts: {
    readonly editionSkipCounts: ReadonlyMap<string, number>;
    readonly filenameSkipCount: number;
    readonly globalReturnSkipCount: number;
  },
): readonly UnsupportedScopeSkip[] => [
  ...(counts.globalReturnSkipCount > 0
    ? [
        {
          caseCount: counts.globalReturnSkipCount,
          reason: UNSUPPORTED_GLOBAL_RETURN_REASON,
          rule: options.ruleId,
          scope: "globalReturn" as const,
        },
      ]
    : []),
  ...(counts.filenameSkipCount > 0
    ? [
        {
          caseCount: counts.filenameSkipCount,
          reason: UNSUPPORTED_FILENAME_REASON,
          rule: options.ruleId,
          scope: "filename" as const,
        },
      ]
    : []),
  ...Array.from(counts.editionSkipCounts, ([edition, caseCount]) => ({
    caseCount,
    reason: options.isTypeAware
      ? `Type-aware ESLint replay cannot verify ecmaVersion ${edition}`
      : `ESLint verdict differs from latest under ecmaVersion ${edition}`,
    rule: options.ruleId,
    scope: "ecmaVersion" as const,
  })),
  ...(options.unsupportedOptionsCaptureFailures > 0
    ? [
        {
          caseCount: options.unsupportedOptionsCaptureFailures,
          reason: UNSUPPORTED_OPTIONS_CAPTURE_REASON,
          rule: options.ruleId,
          scope: "unsupportedOptions" as const,
        },
      ]
    : []),
];

export const filterComparableCases = (
  rawCases: readonly CapturedCase[],
  options: CaseReplayOptions,
): {
  readonly comparableCases: readonly CapturedCase[];
  readonly skippedCount: number;
  readonly unsupportedScopeSkips: readonly UnsupportedScopeSkip[];
} => {
  // Keep distinct editions until each verdict is known. Findings keep the stable approval hash.
  const editionCases = deduplicateByPreference(
    rawCases,
    (item) =>
      `${item.caseHash}:${String(item.ecmaVersion)}:${String(item.parserEcmaVersion)}`,
    (item) => item.hasCustomParser,
  );
  const { candidates, editionSkipCounts, editionSkippedCount } =
    collectEditionCandidates(editionCases, options);
  const finalCandidates = deduplicateByPreference(
    candidates,
    (candidate) => candidate.testCase.caseHash,
    (candidate) => candidate.testCase.hasCustomParser,
  );

  const comparableCases: CapturedCase[] = [];
  let globalReturnSkipCount = 0;
  let filenameSkipCount = 0;
  for (const candidate of finalCandidates) {
    if (candidate.skip === "globalReturn") {
      globalReturnSkipCount += 1;
    } else if (candidate.skip === "filename") {
      filenameSkipCount += 1;
    } else if (candidate.skip == null) {
      comparableCases.push(candidate.testCase);
    }
  }

  return {
    comparableCases,
    skippedCount:
      editionSkippedCount + finalCandidates.length - comparableCases.length,
    unsupportedScopeSkips: buildPreflightScopeSkips(options, {
      editionSkipCounts,
      filenameSkipCount,
      globalReturnSkipCount,
    }),
  };
};
