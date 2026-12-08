import path from "node:path";

import type { CapturedCase, UnsupportedScopeSkip } from "./types.ts";
import { UNSUPPORTED_OPTIONS_CAPTURE_REASON } from "./types.ts";

export const KNOWN_FIXTURE_EXTENSIONS: ReadonlySet<string> = new Set([
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
]);

const TS_EXTENSIONS = new Set([".ts", ".tsx", ".mts", ".cts"]);
const JSX_EXTENSIONS = new Set([".jsx", ".tsx"]);

const UNSUPPORTED_FILENAME_REASON =
  "Oxlint directory selection ignores mixed-case fixture extensions";
const UNSUPPORTED_SOURCE_TYPE_REASON =
  "Oxlint did not confirm a plain-JavaScript sourceType with the same ESLint verdict";

export const shouldUseTsParser = (
  eslintRuleId: string,
  filename: string | undefined,
): boolean => {
  if (
    eslintRuleId.startsWith("@typescript-eslint/") ||
    eslintRuleId.startsWith("vitest/") ||
    eslintRuleId.startsWith("import-x/")
  ) {
    return true;
  }
  if (filename == null) {
    return false;
  }
  return TS_EXTENSIONS.has(path.extname(filename).toLowerCase());
};

export const shouldEnableJsx = (
  eslintRuleId: string,
  testCase: Pick<CapturedCase, "filename" | "jsx">,
): boolean => {
  if (
    testCase.jsx === true ||
    eslintRuleId.startsWith("jsx-a11y-x/") ||
    eslintRuleId.startsWith("react-hooks/")
  ) {
    return true;
  }
  if (testCase.filename != null) {
    return JSX_EXTENSIONS.has(path.extname(testCase.filename).toLowerCase());
  }
  return false;
};

export const isPlainJsSourceModeCase = (
  testCase: Pick<CapturedCase, "filename" | "jsx">,
  options: { readonly eslintRuleId: string; readonly isTypeAware: boolean },
): boolean =>
  !options.isTypeAware &&
  !shouldUseTsParser(options.eslintRuleId, testCase.filename) &&
  !shouldEnableJsx(options.eslintRuleId, testCase);

const getSanitizedFilenameSegments = (
  filename: string | undefined,
): readonly string[] =>
  filename == null || filename.length === 0
    ? []
    : filename
        .replaceAll("\\", "/")
        .split("/")
        .filter(
          (part) =>
            part.length > 0 &&
            part !== "." &&
            part !== ".." &&
            !part.includes(":"),
        );

const getFixtureExtension = (filename: string | undefined): string => {
  const last = getSanitizedFilenameSegments(filename).at(-1);
  return last == null ? "" : path.extname(last);
};

const hasMixedCaseKnownExtension = (filename: string | undefined): boolean => {
  const extension = getFixtureExtension(filename);
  if (extension.length === 0) {
    return false;
  }
  const lower = extension.toLowerCase();
  return KNOWN_FIXTURE_EXTENSIONS.has(lower) && extension !== lower;
};

export const getReplayScopeSkip = (
  testCase: Pick<CapturedCase, "filename">,
): "filename" | null =>
  hasMixedCaseKnownExtension(testCase.filename) ? "filename" : null;

export const filterReplayScopeCases = (
  cases: readonly CapturedCase[],
  ruleId: string,
): {
  readonly comparableCases: readonly CapturedCase[];
  readonly skips: readonly UnsupportedScopeSkip[];
} => {
  const comparableCases: CapturedCase[] = [];
  let filenameSkipCount = 0;
  for (const item of cases) {
    if (getReplayScopeSkip(item) === "filename") {
      filenameSkipCount += 1;
    } else {
      comparableCases.push(item);
    }
  }
  const skips: UnsupportedScopeSkip[] =
    filenameSkipCount > 0
      ? [
          {
            caseCount: filenameSkipCount,
            reason: UNSUPPORTED_FILENAME_REASON,
            rule: ruleId,
            scope: "filename",
          },
        ]
      : [];
  return { comparableCases, skips };
};

export const summarizeUnsupportedScopeSkips = (
  options: {
    readonly isTypeAware: boolean;
    readonly ruleId: string;
    readonly unsupportedOptionsCaptureFailures: number;
  },
  editionSkipCounts: ReadonlyMap<string, number>,
  preEditionSkips: readonly UnsupportedScopeSkip[],
): readonly UnsupportedScopeSkip[] => [
  ...preEditionSkips,
  ...Array.from(editionSkipCounts, ([edition, caseCount]) => ({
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

export const appendSourceTypeScopeSkip = (
  skips: readonly UnsupportedScopeSkip[],
  ruleId: string,
  caseCount: number,
): readonly UnsupportedScopeSkip[] =>
  caseCount > 0
    ? [
        ...skips,
        {
          caseCount,
          reason: UNSUPPORTED_SOURCE_TYPE_REASON,
          rule: ruleId,
          scope: "sourceType",
        },
      ]
    : skips;

export const deduplicateRuleCases = (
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
