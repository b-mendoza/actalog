import path from "node:path";

import type { FixtureWorkspace } from "./fixture-workspace.ts";
import type { PlainJsSourceType } from "./types.ts";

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

export const buildSourceModeOxlintConfig = (
  rows: FixtureWorkspace["rows"],
): Readonly<Record<string, unknown>> => {
  const markerRows = rows.filter((row) => row.initialMode === "missing");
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
