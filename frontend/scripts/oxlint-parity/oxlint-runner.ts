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
} from "./oxlint-source-mode.ts";
import { resolveOxlintFixture } from "./replay-scope.ts";
import type { NonEmptyCapturedCases, OxlintCaseOutcome } from "./types.ts";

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

export interface OxlintGroupInput {
  readonly cases: NonEmptyCapturedCases;
  readonly compilerOptions?: Readonly<Record<string, unknown>>;
  readonly eslintRuleId: string;
  readonly oxlintBin?: string;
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

interface OxlintExecution {
  readonly exitCode: number | null;
  readonly signal: NodeJS.Signals | null;
  readonly stderr: string;
  readonly stdout: string;
}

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
): null => {
  const detail = `${execution.stdout}\n${execution.stderr}`.trim();
  if (
    execution.signal == null &&
    execution.exitCode === 1 &&
    isRuleConfigFailure(detail)
  ) {
    return null;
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

const applyDiagnostic = (
  outcome: OxlintCaseOutcome,
  canObserveMarker: boolean,
  diagnostic: OxlintDiagnostic,
): OxlintCaseOutcome => {
  if (isSourceModeDiagnostic(diagnostic.code)) {
    const mode = canObserveMarker
      ? parseSourceModeMessage(diagnostic.message)
      : null;
    return mode == null ? outcome : { ...outcome, observedSourceMode: mode };
  }
  if (diagnostic.code == null || diagnostic.code.length === 0) {
    return { ...outcome, verdict: "parse-error" };
  }
  return outcome.verdict === "parse-error"
    ? outcome
    : { ...outcome, verdict: "report" };
};

const collectOxlintOutcomes = (
  diagnostics: readonly OxlintDiagnostic[],
  workspace: FixtureWorkspace,
): readonly OxlintCaseOutcome[] => {
  const outcomes: OxlintCaseOutcome[] = workspace.rows.map((row) =>
    row.initialMode == null
      ? { verdict: "clean" }
      : { observedSourceMode: row.initialMode, verdict: "clean" },
  );
  for (const diagnostic of diagnostics) {
    if (diagnostic.filename == null) {
      continue;
    }
    const row = workspace.resolveRow(diagnostic.filename);
    const current = row == null ? undefined : outcomes[row.index];
    if (row != null && current != null) {
      outcomes[row.index] = applyDiagnostic(
        current,
        row.initialMode === "missing",
        diagnostic,
      );
    }
  }
  return outcomes;
};

const parseOxlintExecution = (
  execution: OxlintExecution,
  oxlintRuleId: string,
  workspace: FixtureWorkspace,
): readonly OxlintCaseOutcome[] | null => {
  const trimmed = execution.stdout.trim();
  const hasNormalExit =
    execution.signal == null &&
    (execution.exitCode === 0 || execution.exitCode === 1);
  if (!hasNormalExit || !trimmed.startsWith("{")) {
    return handleOxlintFailure(execution, oxlintRuleId);
  }

  const parsed = oxlintOutputSchema.parse(JSON.parse(trimmed));
  if (parsed.number_of_files !== workspace.rows.length) {
    throw new Error(
      `Oxlint runner failed for ${oxlintRuleId}: Oxlint linted ${String(parsed.number_of_files)} of ${String(workspace.rows.length)} staged fixture files`,
    );
  }

  return collectOxlintOutcomes(parsed.diagnostics, workspace);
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
): Promise<readonly OxlintCaseOutcome[] | null> => {
  const [firstCase] = input.cases;
  const oxlintRuleId = firstCase.rule;
  const slashIndex = oxlintRuleId.indexOf("/");
  const workspace = await createFixtureWorkspace({
    cases: input.cases,
    ...(input.compilerOptions != null && {
      compilerOptions: input.compilerOptions,
    }),
    prefix: "oxlint-parity-run-",
    resolveFixture: (testCase) =>
      resolveOxlintFixture(testCase, input.eslintRuleId, input.typeAware),
    typeAware: input.typeAware,
  });

  try {
    const normalizedGlobals = normalizeRuleGlobals(firstCase.globals);
    const normalizedSettings = normalizeOxlintSettings(firstCase.settings);
    const configObject = {
      categories: { correctness: "off" },
      env: { builtin: true, es2026: true },
      ...(normalizedGlobals != null && { globals: normalizedGlobals }),
      plugins: slashIndex === -1 ? [] : [oxlintRuleId.slice(0, slashIndex)],
      rules: {
        [oxlintRuleId]: buildErrorRuleEntry(firstCase.options),
      },
      ...(normalizedSettings != null && { settings: normalizedSettings }),
      ...buildSourceModeOxlintConfig(workspace.rows),
    };

    const configPath = path.join(workspace.directory, ".oxlintrc.json");
    await writeFile(configPath, JSON.stringify(configObject), "utf-8");

    const execution = await runOxlintProcess(
      configPath,
      workspace.directory,
      input,
    );
    return parseOxlintExecution(execution, oxlintRuleId, workspace);
  } finally {
    await workspace.cleanup();
  }
};
