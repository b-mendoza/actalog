import path from "node:path";

import type { CapturedCase, UnsupportedScopeSkip } from "./types.ts";

const KNOWN_FIXTURE_EXTENSIONS: ReadonlySet<string> = new Set([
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

const getSanitizedFilenameSegments = (filename: string | undefined): string[] =>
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

export const sanitizeRelativeFixturePath = (
  filename: string | undefined,
  fallbackName: string,
  unknownExtensionSuffix: string,
): string => {
  const segments = getSanitizedFilenameSegments(filename);
  const last = segments.at(-1);
  if (last == null) {
    return fallbackName;
  }
  const extension = path.extname(last).toLowerCase();
  if (!KNOWN_FIXTURE_EXTENSIONS.has(extension)) {
    segments[segments.length - 1] = `${last}${unknownExtensionSuffix}`;
  }
  return segments.join("/");
};

export const hasMixedCaseKnownExtension = (
  filename: string | undefined,
): boolean => {
  const last = getSanitizedFilenameSegments(filename).at(-1);
  const extension = last == null ? "" : path.extname(last);
  if (extension.length === 0) {
    return false;
  }
  const lower = extension.toLowerCase();
  return KNOWN_FIXTURE_EXTENSIONS.has(lower) && extension !== lower;
};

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
