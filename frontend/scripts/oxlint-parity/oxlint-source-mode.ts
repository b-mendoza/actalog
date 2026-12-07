import path from "node:path";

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

export interface PlainJsSourceModeTracker {
  readonly allJsCaseIndices: number[];
  readonly observeJsCaseIndices: number[];
  readonly observeJsHashes: Set<string>;
  readonly staticSourceModes: Map<string, PlainJsSourceType>;
}

export const createPlainJsSourceModeTracker = (): PlainJsSourceModeTracker => ({
  allJsCaseIndices: [],
  observeJsCaseIndices: [],
  observeJsHashes: new Set(),
  staticSourceModes: new Map(),
});

export const recordStagedPlainJsSourceMode = (
  tracker: PlainJsSourceModeTracker,
  entry: {
    readonly caseHash: string;
    readonly caseIndex: number;
    readonly isPlainJsEligible: boolean;
    readonly relativePath: string;
  },
): void => {
  const stagedExtension = path.extname(entry.relativePath);
  if (stagedExtension === ".js") {
    tracker.allJsCaseIndices.push(entry.caseIndex);
  }
  if (!entry.isPlainJsEligible) {
    return;
  }
  if (stagedExtension === ".mjs") {
    tracker.staticSourceModes.set(entry.caseHash, "module");
  } else if (stagedExtension === ".cjs") {
    tracker.staticSourceModes.set(entry.caseHash, "commonjs");
  } else if (stagedExtension === ".js") {
    tracker.observeJsHashes.add(entry.caseHash);
    tracker.observeJsCaseIndices.push(entry.caseIndex);
  }
};

export const buildSourceModeOxlintConfig = (
  tracker: PlainJsSourceModeTracker,
): Readonly<Record<string, unknown>> => {
  if (tracker.observeJsCaseIndices.length === 0) {
    return {};
  }
  const files =
    tracker.observeJsCaseIndices.length === tracker.allJsCaseIndices.length
      ? ALL_JS_FILES_GLOB
      : tracker.observeJsCaseIndices.map(
          (index) => `case-${String(index)}/**/*.js`,
        );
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

const parseSourceModeMessage = (
  message: string | undefined,
): PlainJsSourceType | null => {
  if (message?.startsWith(SOURCE_MODE_MESSAGE_PREFIX) !== true) {
    return null;
  }
  const mode = message.slice(SOURCE_MODE_MESSAGE_PREFIX.length);
  return VALID_SOURCE_MODES[mode] ?? null;
};

export interface SourceModeDiagnosticItem {
  readonly code?: string | undefined;
  readonly filename?: string | undefined;
  readonly message?: string | undefined;
}

const recordObservedMarker = (
  diagnostic: SourceModeDiagnosticItem,
  resolveHash: (filename: string) => string | undefined,
  state: {
    readonly observedSourceModes: Map<string, ObservedPlainJsSourceMode>;
    readonly observeJsHashes: ReadonlySet<string>;
  },
): void => {
  if (diagnostic.filename == null) {
    return;
  }
  const hash = resolveHash(diagnostic.filename);
  const mode = parseSourceModeMessage(diagnostic.message);
  if (hash != null && mode != null && state.observeJsHashes.has(hash)) {
    state.observedSourceModes.set(hash, mode);
  }
};

export const extractSourceModeDiagnostics = <
  TDiagnostic extends SourceModeDiagnosticItem,
>(
  diagnostics: readonly TDiagnostic[],
  resolveHash: (filename: string) => string | undefined,
  tracker: PlainJsSourceModeTracker,
): {
  readonly observedSourceModes: ReadonlyMap<string, ObservedPlainJsSourceMode>;
  readonly ruleDiagnostics: readonly TDiagnostic[];
} => {
  const observedSourceModes = new Map<string, ObservedPlainJsSourceMode>(
    tracker.staticSourceModes,
  );
  const ruleDiagnostics: TDiagnostic[] = [];
  const state = {
    observedSourceModes,
    observeJsHashes: tracker.observeJsHashes,
  };

  for (const diagnostic of diagnostics) {
    if (diagnostic.code === SOURCE_MODE_DIAGNOSTIC_CODE) {
      recordObservedMarker(diagnostic, resolveHash, state);
      continue;
    }
    ruleDiagnostics.push(diagnostic);
  }

  for (const hash of tracker.observeJsHashes) {
    if (!observedSourceModes.has(hash)) {
      observedSourceModes.set(hash, "missing");
    }
  }

  return { observedSourceModes, ruleDiagnostics };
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
