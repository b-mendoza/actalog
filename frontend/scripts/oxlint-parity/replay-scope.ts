import path from "node:path";

import type { CapturedCase, ObservedPlainJsSourceMode } from "./types.ts";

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

export interface FixtureTarget {
  readonly initialMode?: ObservedPlainJsSourceMode;
  readonly relativePath: string;
}

interface LanguageFlags {
  readonly isJsx: boolean;
  readonly isTs: boolean;
}

interface EslintLanguage extends LanguageFlags {
  readonly filename: string;
}

const languageDefaults = (
  eslintRuleId: string,
  testCase: CapturedCase,
): LanguageFlags => ({
  isJsx:
    testCase.jsx === true ||
    eslintRuleId.startsWith("jsx-a11y-x/") ||
    eslintRuleId.startsWith("react-hooks/"),
  isTs:
    eslintRuleId.startsWith("@typescript-eslint/") ||
    eslintRuleId.startsWith("vitest/") ||
    eslintRuleId.startsWith("import-x/"),
});

const addRawExtensionFlags = (
  defaults: LanguageFlags,
  filename: string | undefined,
): LanguageFlags => {
  const extension =
    filename == null ? "" : path.extname(filename).toLowerCase();
  return {
    isJsx: defaults.isJsx || JSX_EXTENSIONS.has(extension),
    isTs: defaults.isTs || TS_EXTENSIONS.has(extension),
  };
};

const fallbackEslintFilename = (flags: LanguageFlags): string => {
  if (flags.isTs) {
    return flags.isJsx ? "case.tsx" : "case.ts";
  }
  return flags.isJsx ? "case.jsx" : "case.js";
};

export const resolveEslintLanguage = (
  eslintRuleId: string,
  testCase: CapturedCase,
): EslintLanguage => {
  const flags = addRawExtensionFlags(
    languageDefaults(eslintRuleId, testCase),
    testCase.filename,
  );
  return {
    filename: testCase.filename ?? fallbackEslintFilename(flags),
    ...flags,
  };
};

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

export const resolveTypedFixture = (testCase: CapturedCase): FixtureTarget => ({
  relativePath: sanitizeRelativeFixturePath(
    testCase.filename,
    testCase.jsx === true ? "case.tsx" : "case.ts",
    ".ts",
  ),
});

const resolvePlainJsSuffix = (
  sourceType: CapturedCase["sourceType"],
  isUnnamed: boolean,
): string => {
  const effective = isUnnamed ? (sourceType ?? "module") : sourceType;
  if (effective === "commonjs") {
    return ".cjs";
  }
  return effective === "module" ? ".mjs" : ".js";
};

const resolveOxlintSuffix = (
  testCase: CapturedCase,
  defaults: LanguageFlags,
  isTypeAware: boolean,
): string => {
  if (isTypeAware || defaults.isTs) {
    return defaults.isJsx ? ".tsx" : ".ts";
  }
  if (defaults.isJsx) {
    return ".jsx";
  }
  const isUnnamed = testCase.filename == null || testCase.filename.length === 0;
  return resolvePlainJsSuffix(testCase.sourceType, isUnnamed);
};

const resolveInitialSourceMode = (
  relativePath: string,
): ObservedPlainJsSourceMode | undefined => {
  const extension = path.extname(relativePath);
  if (extension === ".mjs") {
    return "module";
  }
  if (extension === ".cjs") {
    return "commonjs";
  }
  return extension === ".js" ? "missing" : undefined;
};

export const resolveOxlintFixture = (
  testCase: CapturedCase,
  eslintRuleId: string,
  isTypeAware: boolean,
): FixtureTarget => {
  const defaults = languageDefaults(eslintRuleId, testCase);
  const suffix = resolveOxlintSuffix(testCase, defaults, isTypeAware);
  const stem = eslintRuleId.startsWith("vitest/") ? "case.test" : "case";
  const relativePath = sanitizeRelativeFixturePath(
    testCase.filename,
    `${stem}${suffix}`,
    suffix,
  );
  const rawFlags = addRawExtensionFlags(defaults, testCase.filename);
  const isPlainJs = !isTypeAware && !rawFlags.isTs && !rawFlags.isJsx;
  const initialMode = isPlainJs
    ? resolveInitialSourceMode(relativePath)
    : undefined;
  return initialMode == null ? { relativePath } : { initialMode, relativePath };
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
