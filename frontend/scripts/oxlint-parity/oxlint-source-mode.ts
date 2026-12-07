import path from "node:path";

import type { CapturedCase } from "./types.ts";

const isTsStagingRule = (rule: string): boolean =>
  rule.startsWith("typescript/") ||
  rule.startsWith("vitest/") ||
  rule.startsWith("import/");

const isJsxStagingRule = (rule: string): boolean =>
  rule.startsWith("jsx-a11y/") || rule.startsWith("react/");

const inferJsExtension = (sourceType: CapturedCase["sourceType"]): string => {
  if (sourceType === "commonjs") {
    return ".cjs";
  }
  return sourceType === "module" ? ".mjs" : ".js";
};

const inferPlainJsExtension = (
  sourceType: CapturedCase["sourceType"],
  isUnnamed: boolean,
): string =>
  inferJsExtension(isUnnamed ? (sourceType ?? "module") : sourceType);

const inferOxlintExtension = (
  testCase: CapturedCase,
  flags: {
    readonly isDefaultTs: boolean;
    readonly isTypeAware: boolean;
    readonly isUnnamed: boolean;
  },
): string => {
  const isTs =
    flags.isTypeAware || flags.isDefaultTs || isTsStagingRule(testCase.rule);
  const isJsx = testCase.jsx === true || isJsxStagingRule(testCase.rule);
  if (isTs) {
    return isJsx ? ".tsx" : ".ts";
  }
  return isJsx
    ? ".jsx"
    : inferPlainJsExtension(testCase.sourceType, flags.isUnnamed);
};

export const sanitizeOxlintRelativeFilename = (
  testCase: CapturedCase,
  flags: {
    readonly isDefaultTs: boolean;
    readonly isTypeAware: boolean;
    readonly knownExtensions: ReadonlySet<string>;
  },
): string => {
  const filename = testCase.filename ?? "";
  const isUnnamed = filename.length === 0;
  const defaultExtension = inferOxlintExtension(testCase, {
    ...flags,
    isUnnamed,
  });
  const fallbackName = testCase.rule.startsWith("vitest/")
    ? `case.test${defaultExtension}`
    : `case${defaultExtension}`;
  if (isUnnamed) {
    return fallbackName;
  }
  const segments = filename
    .replaceAll("\\", "/")
    .split("/")
    .filter(
      (part) =>
        part.length > 0 && part !== "." && part !== ".." && !part.includes(":"),
    );
  const last = segments.at(-1);
  if (last == null) {
    return fallbackName;
  }
  const extension = path.extname(last).toLowerCase();
  if (!flags.knownExtensions.has(extension)) {
    segments[segments.length - 1] = `${last}${defaultExtension}`;
  }
  return segments.join("/");
};
