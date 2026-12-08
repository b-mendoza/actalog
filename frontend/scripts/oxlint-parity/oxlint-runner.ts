import { spawn } from "node:child_process";
import { once } from "node:events";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { buffer } from "node:stream/consumers";

import * as z from "zod";

import type { FixtureWorkspace } from "./fixture-workspace.ts";
import {
  buildErrorRuleEntry,
  createFixtureWorkspace,
  normalizeRuleGlobals,
} from "./fixture-workspace.ts";
import {
  buildSourceModeOxlintConfig,
  isSourceModeDiagnostic,
  parseSourceModeMessage,
  planPlainJsSourceMode,
  sanitizeOxlintRelativeFilename,
} from "./oxlint-source-mode.ts";
import { isPlainJsSourceModeCase } from "./replay-scope.ts";
import type {
  NonEmptyCapturedCases,
  ObservedPlainJsSourceMode,
  OxlintCaseOutcome,
  OxlintCaseVerdict,
} from "./types.ts";

const BIN_DIRECTORY = path.resolve(
  import.meta.dirname,
  "../../node_modules/.bin",
);
const OXLINT_BIN = path.join(BIN_DIRECTORY, "oxlint");
const OXLINT_TIMEOUT_MS = 120_000;

const oxlintDiagnosticSchema = z.object({
  code: z.string().trim().optional(),
  // eslint-disable-next-line zod/prefer-string-schema-with-trim -- File paths come verbatim from Oxlint JSON output.
  filename: z.string().optional(),
  // eslint-disable-next-line zod/prefer-string-schema-with-trim -- Diagnostic messages are external output.
  message: z.string().optional(),
});

const oxlintOutputSchema = z.object({
  diagnostics: z.array(oxlintDiagnosticSchema),
  number_of_files: z.int().nonnegative(),
});
type OxlintDiagnostic = z.output<typeof oxlintDiagnosticSchema>;

const OXLINT_PLUGIN_PREFIXES: Readonly<Record<string, string>> = {
  import: "import",
  "jsx-a11y": "jsx-a11y",
  node: "node",
  promise: "promise",
  react: "react",
  typescript: "typescript",
  unicorn: "unicorn",
  vitest: "vitest",
};

export interface OxlintGroupInput {
  readonly cases: NonEmptyCapturedCases;
  readonly compilerOptions?: Readonly<Record<string, unknown>>;
  readonly defaultTs?: boolean;
  readonly eslintRuleId?: string;
  readonly oxlintBin?: string;
  readonly oxlintRuleId: string;
  readonly typeAware: boolean;
}

export type OxlintGroupResult =
  | {
      readonly outcomes: readonly OxlintCaseOutcome[];
      readonly status: "ok";
    }
  | {
      readonly errorMessage: string;
      readonly status: "unsupported-option";
    };

interface OxlintRowState {
  readonly caseDirectoryName: string;
  readonly needsMarker: boolean;
  readonly observedSourceMode: ObservedPlainJsSourceMode | undefined;
  readonly relativePath: string;
  readonly verdict: OxlintCaseVerdict;
}

interface OxlintExecution {
  readonly exitCode: number | null;
  readonly signal: NodeJS.Signals | null;
  readonly stderr: string;
  readonly stdout: string;
}

const getOxlintPlugins = (oxlintRuleId: string): string[] => {
  const slashIndex = oxlintRuleId.indexOf("/");
  if (slashIndex === -1) {
    return [];
  }
  const prefix = oxlintRuleId.slice(0, slashIndex);
  const plugin = OXLINT_PLUGIN_PREFIXES[prefix];
  return plugin == null ? [] : [plugin];
};

const normalizeOxlintSettings = (
  settings?: Readonly<Record<string, unknown>>,
): Record<string, unknown> | undefined => {
  if (settings == null) {
    return undefined;
  }
  const normalized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(settings)) {
    const targetKey = key === "jsx-a11y-x" ? "jsx-a11y" : key;
    normalized[targetKey] = value;
  }
  return Object.keys(normalized).length > 0 ? normalized : undefined;
};

// A plugin load failure is a runner fault, not an unsupported rule option.
const isRuleConfigFailure = (detail: string): boolean =>
  !detail.includes("Failed to load JS plugin") &&
  (detail.includes("Failed to parse oxlint configuration") ||
    detail.includes("Invalid configuration for rule"));

const handleOxlintFailure = (
  execution: OxlintExecution,
  oxlintRuleId: string,
): OxlintGroupResult => {
  const detail = `${execution.stdout}\n${execution.stderr}`.trim();
  if (
    execution.signal == null &&
    execution.exitCode === 1 &&
    isRuleConfigFailure(detail)
  ) {
    return {
      errorMessage: detail,
      status: "unsupported-option",
    };
  }
  const termination =
    execution.signal == null
      ? `exit code ${String(execution.exitCode)}`
      : `signal ${execution.signal}`;
  const suffix = detail.length > 0 ? `: ${detail}` : " without JSON output";
  throw new Error(
    `Oxlint runner failed for ${oxlintRuleId}: Oxlint ended with ${termination}${suffix}`,
  );
};

const applyRowDiagnostic = (
  rowState: OxlintRowState,
  diagnostic: OxlintDiagnostic,
): OxlintRowState => {
  if (isSourceModeDiagnostic(diagnostic.code)) {
    const mode = rowState.needsMarker
      ? parseSourceModeMessage(diagnostic.message)
      : null;
    return mode == null ? rowState : { ...rowState, observedSourceMode: mode };
  }
  if (diagnostic.code == null || diagnostic.code.length === 0) {
    return { ...rowState, verdict: "parse-error" };
  }
  return rowState.verdict === "parse-error"
    ? rowState
    : { ...rowState, verdict: "report" };
};

const collectOxlintOutcomes = (
  diagnostics: readonly OxlintDiagnostic[],
  rowStates: readonly OxlintRowState[],
  workspace: FixtureWorkspace,
): readonly OxlintCaseOutcome[] => {
  const nextRowStates = [...rowStates];
  for (const diagnostic of diagnostics) {
    if (diagnostic.filename == null) {
      continue;
    }
    const row = workspace.resolveRow(diagnostic.filename);
    const current = row == null ? undefined : nextRowStates[row.index];
    if (row != null && current != null) {
      nextRowStates[row.index] = applyRowDiagnostic(current, diagnostic);
    }
  }
  return nextRowStates.map((rowState) => ({
    ...(rowState.observedSourceMode != null && {
      observedSourceMode: rowState.observedSourceMode,
    }),
    verdict: rowState.verdict,
  }));
};

const parseOxlintExecution = (
  execution: OxlintExecution,
  context: {
    readonly oxlintRuleId: string;
    readonly rowStates: readonly OxlintRowState[];
    readonly workspace: FixtureWorkspace;
  },
): OxlintGroupResult => {
  const trimmed = execution.stdout.trim();
  const hasNormalExit =
    execution.signal == null &&
    (execution.exitCode === 0 || execution.exitCode === 1);
  if (!hasNormalExit || !trimmed.startsWith("{")) {
    return handleOxlintFailure(execution, context.oxlintRuleId);
  }

  const parsed = oxlintOutputSchema.parse(JSON.parse(trimmed));
  if (parsed.number_of_files !== context.rowStates.length) {
    throw new Error(
      `Oxlint runner failed for ${context.oxlintRuleId}: Oxlint linted ${String(parsed.number_of_files)} of ${String(context.rowStates.length)} staged fixture files`,
    );
  }

  return {
    outcomes: collectOxlintOutcomes(
      parsed.diagnostics,
      context.rowStates,
      context.workspace,
    ),
    status: "ok",
  };
};

const runOxlintProcess = async (
  configPath: string,
  temporaryDirectory: string,
  input: OxlintGroupInput,
): Promise<OxlintExecution> => {
  const cliArguments = ["--config", configPath, "--format", "json"];
  if (input.typeAware) {
    cliArguments.push("--type-aware");
  }
  cliArguments.push(temporaryDirectory);

  const child = spawn(input.oxlintBin ?? OXLINT_BIN, cliArguments, {
    cwd: temporaryDirectory,
    env: {
      ...process.env,
      PATH: [BIN_DIRECTORY, process.env["PATH"]]
        .filter(Boolean)
        .join(path.delimiter),
    },
    signal: AbortSignal.timeout(OXLINT_TIMEOUT_MS),
    stdio: ["ignore", "pipe", "pipe"],
  });
  const [stdoutBuffer, stderrBuffer] = await Promise.all([
    buffer(child.stdout),
    buffer(child.stderr),
    once(child, "close"),
  ]);

  return {
    exitCode: child.exitCode,
    signal: child.signalCode,
    stderr: stderrBuffer.toString("utf-8"),
    stdout: stdoutBuffer.toString("utf-8"),
  };
};

export const runOxlintOnGroup = async (
  input: OxlintGroupInput,
): Promise<OxlintGroupResult> => {
  const [firstCase] = input.cases;
  const isDefaultTs = input.defaultTs === true;
  const eslintRuleId = input.eslintRuleId ?? input.oxlintRuleId;
  const workspace = await createFixtureWorkspace({
    cases: input.cases,
    ...(input.compilerOptions != null && {
      compilerOptions: input.compilerOptions,
    }),
    prefix: "oxlint-parity-run-",
    resolveRelativePath: (testCase) =>
      sanitizeOxlintRelativeFilename(testCase, {
        isDefaultTs,
        isTypeAware: input.typeAware,
      }),
    typeAware: input.typeAware,
  });

  try {
    const rowStates: OxlintRowState[] = workspace.rows.map((row) => {
      const plan = planPlainJsSourceMode({
        isPlainJsEligible:
          !isDefaultTs &&
          isPlainJsSourceModeCase(row.testCase, {
            eslintRuleId,
            isTypeAware: input.typeAware,
          }),
        relativePath: row.relativePath,
      });
      return {
        caseDirectoryName: row.caseDirectoryName,
        needsMarker: plan.needsMarker,
        observedSourceMode: plan.initialMode,
        relativePath: row.relativePath,
        verdict: "clean",
      };
    });

    const normalizedGlobals = normalizeRuleGlobals(firstCase.globals);
    const normalizedSettings = normalizeOxlintSettings(firstCase.settings);
    const configObject = {
      categories: { correctness: "off" },
      env: { builtin: true, es2026: true },
      ...(normalizedGlobals != null && { globals: normalizedGlobals }),
      plugins: getOxlintPlugins(input.oxlintRuleId),
      rules: {
        [input.oxlintRuleId]: buildErrorRuleEntry(firstCase.options),
      },
      ...(normalizedSettings != null && { settings: normalizedSettings }),
      ...buildSourceModeOxlintConfig(rowStates),
    };

    const configPath = path.join(workspace.directory, ".oxlintrc.json");
    await writeFile(configPath, JSON.stringify(configObject), "utf-8");

    const execution = await runOxlintProcess(
      configPath,
      workspace.directory,
      input,
    );
    return parseOxlintExecution(execution, {
      oxlintRuleId: input.oxlintRuleId,
      rowStates,
      workspace,
    });
  } finally {
    await workspace.cleanup();
  }
};
