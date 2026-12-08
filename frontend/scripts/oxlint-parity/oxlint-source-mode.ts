import path from "node:path";

import { sanitizeRelativeFixturePath } from "./replay-scope.ts";
import type { CapturedCase, PlainJsSourceType } from "./types.ts";

export type ObservedPlainJsSourceMode = PlainJsSourceType | "missing";

const SOURCE_MODE_PLUGIN_NAME = "parity-source-mode";
const SOURCE_MODE_RULE_NAME = "observe-source-type";
const SOURCE_MODE_RULE_ID = `${SOURCE_MODE_PLUGIN_NAME}/${SOURCE_MODE_RULE_NAME}`;
const SOURCE_MODE_DIAGNOSTIC_CODE = `${SOURCE_MODE_PLUGIN_NAME}(${SOURCE_MODE_RULE_NAME})`;
const SOURCE_MODE_MESSAGE_PREFIX = "sourceType:";
const ALL_JS_FILES_GLOB: readonly string[] = ["**/*.js"];
const SOURCE_MODE_OVERRIDE_RULES: Readonly<Record<string, string>> = {
  [SOURCE_MODE_RULE_ID]: "warn",
};
const VALID_SOURCE_MODES: Readonly<Record<string, PlainJsSourceType>> = {
  commonjs: "commonjs",
  module: "module",
  script: "script",
};

const OXLINT_SOURCE_MODE_PLUGIN_PATH = path.join(
  import.meta.dirname,
  "oxlint-source-mode.ts",
);

interface ProgramAstNode {
  readonly sourceType?: string;
}

interface SourceModeRuleContext {
  readonly report: (descriptor: {
    readonly message: string;
    readonly node: unknown;
  }) => void;
}

const oxlintSourceModePlugin = {
  meta: {
    name: SOURCE_MODE_PLUGIN_NAME,
  },
  rules: {
    [SOURCE_MODE_RULE_NAME]: {
      create(context: SourceModeRuleContext) {
        return {
          Program(node: ProgramAstNode): void {
            context.report({
              message: `${SOURCE_MODE_MESSAGE_PREFIX}${node.sourceType ?? "unknown"}`,
              node,
            });
          },
        };
      },
      meta: {
        type: "problem",
      },
    },
  },
};

/**
@public
*/
export default oxlintSourceModePlugin;

interface SourceModeObservationRow {
  readonly caseDirectoryName: string;
  readonly needsMarker: boolean;
  readonly relativePath: string;
}

export const planPlainJsSourceMode = (entry: {
  readonly isPlainJsEligible: boolean;
  readonly relativePath: string;
}): {
  readonly initialMode: ObservedPlainJsSourceMode | undefined;
  readonly needsMarker: boolean;
} => {
  if (!entry.isPlainJsEligible) {
    return { initialMode: undefined, needsMarker: false };
  }
  const stagedExtension = path.extname(entry.relativePath);
  if (stagedExtension === ".mjs") {
    return { initialMode: "module", needsMarker: false };
  }
  if (stagedExtension === ".cjs") {
    return { initialMode: "commonjs", needsMarker: false };
  }
  if (stagedExtension === ".js") {
    return { initialMode: "missing", needsMarker: true };
  }
  return { initialMode: undefined, needsMarker: false };
};

export const buildSourceModeOxlintConfig = (
  rows: readonly SourceModeObservationRow[],
): Readonly<Record<string, unknown>> => {
  const markerRows = rows.filter((row) => row.needsMarker);
  if (markerRows.length === 0) {
    return {};
  }
  const allJsCount = rows.filter(
    (row) => path.extname(row.relativePath) === ".js",
  ).length;
  const files =
    markerRows.length === allJsCount
      ? ALL_JS_FILES_GLOB
      : markerRows.map((row) => `${row.caseDirectoryName}/**/*.js`);
  return {
    jsPlugins: [OXLINT_SOURCE_MODE_PLUGIN_PATH],
    overrides: [
      {
        files,
        rules: SOURCE_MODE_OVERRIDE_RULES,
      },
    ],
  };
};

export const isSourceModeDiagnostic = (code: string | undefined): boolean =>
  code === SOURCE_MODE_DIAGNOSTIC_CODE;

export const parseSourceModeMessage = (
  message: string | undefined,
): PlainJsSourceType | null => {
  if (message?.startsWith(SOURCE_MODE_MESSAGE_PREFIX) !== true) {
    return null;
  }
  const mode = message.slice(SOURCE_MODE_MESSAGE_PREFIX.length);
  return VALID_SOURCE_MODES[mode] ?? null;
};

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
  },
): string => {
  const isUnnamed = testCase.filename == null || testCase.filename.length === 0;
  const defaultExtension = inferOxlintExtension(testCase, {
    ...flags,
    isUnnamed,
  });
  const fallbackName = testCase.rule.startsWith("vitest/")
    ? `case.test${defaultExtension}`
    : `case${defaultExtension}`;
  return sanitizeRelativeFixturePath(
    testCase.filename,
    fallbackName,
    defaultExtension,
  );
};
