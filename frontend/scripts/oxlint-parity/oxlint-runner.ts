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
import type {
  ObservedPlainJsSourceMode,
  PlainJsSourceModeTracker,
} from "./oxlint-source-mode.ts";
import {
  buildSourceModeOxlintConfig,
  createPlainJsSourceModeTracker,
  extractSourceModeDiagnostics,
  recordStagedPlainJsSourceMode,
  sanitizeOxlintRelativeFilename,
} from "./oxlint-source-mode.ts";
import { isPlainJsSourceModeCase } from "./replay-scope.ts";
import type { NonEmptyCapturedCases } from "./types.ts";

const FRONTEND_DIRECTORY = path.resolve(import.meta.dirname, "../..");
const BIN_DIRECTORY = path.join(FRONTEND_DIRECTORY, "node_modules/.bin");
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
  readonly defaultTs?: boolean;
  readonly eslintRuleId?: string;
  readonly compilerOptions?: Readonly<Record<string, unknown>>;
  readonly oxlintBin?: string;
  readonly oxlintRuleId: string;
  readonly typeAware: boolean;
}

export interface OxlintGroupResult {
  readonly errorMessage?: string;
  readonly observedSourceModes: ReadonlyMap<string, ObservedPlainJsSourceMode>;
  readonly parseErrorHashes: ReadonlySet<string>;
  readonly reportedHashes: ReadonlySet<string>;
  readonly status: "ok" | "unsupported-option" | "error";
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

interface DiagnosticLookupContext {
  readonly sourceModeTracker: PlainJsSourceModeTracker;
  readonly workspace: FixtureWorkspace;
}

const lookupDiagnosticHash = (
  filename: string,
  context: DiagnosticLookupContext,
): string | undefined =>
  context.workspace.resolveRow(filename)?.testCase.caseHash;

interface OxlintDiagnosticItem {
  readonly code?: string | undefined;
  readonly filename?: string | undefined;
}

const recordDiagnosticHash = (
  diagnostic: OxlintDiagnosticItem,
  context: DiagnosticLookupContext,
  sets: {
    readonly parseErrorHashes: Set<string>;
    readonly reportedHashes: Set<string>;
  },
): void => {
  if (diagnostic.filename == null) {
    return;
  }
  const hash = lookupDiagnosticHash(diagnostic.filename, context);
  if (hash == null) {
    return;
  }
  if (diagnostic.code != null && diagnostic.code.length > 0) {
    sets.reportedHashes.add(hash);
  } else {
    sets.parseErrorHashes.add(hash);
  }
};

const collectDiagnosticHashes = (
  diagnostics: readonly OxlintDiagnosticItem[],
  context: DiagnosticLookupContext,
): {
  readonly parseErrorHashes: ReadonlySet<string>;
  readonly reportedHashes: ReadonlySet<string>;
} => {
  const sets = {
    parseErrorHashes: new Set<string>(),
    reportedHashes: new Set<string>(),
  };
  for (const diagnostic of diagnostics) {
    recordDiagnosticHash(diagnostic, context, sets);
  }
  return sets;
};

interface OxlintExecution {
  readonly exitCode: number | null;
  readonly signal: NodeJS.Signals | null;
  readonly stderr: string;
  readonly stdout: string;
}

// A plugin load failure is a runner fault, not an unsupported rule option.
const isRuleConfigFailure = (detail: string): boolean =>
  !detail.includes("Failed to load JS plugin") &&
  (detail.includes("Failed to parse oxlint configuration") ||
    detail.includes("Invalid configuration for rule"));

const handleOxlintFailure = (execution: OxlintExecution): OxlintGroupResult => {
  const detail = `${execution.stdout}\n${execution.stderr}`.trim();
  const isConfigFailure =
    execution.signal == null &&
    execution.exitCode === 1 &&
    isRuleConfigFailure(detail);
  const termination =
    execution.signal == null
      ? `exit code ${String(execution.exitCode)}`
      : `signal ${execution.signal}`;
  const suffix = detail.length > 0 ? `: ${detail}` : " without JSON output";
  return {
    errorMessage: isConfigFailure
      ? detail
      : `Oxlint ended with ${termination}${suffix}`,
    observedSourceModes: new Map(),
    parseErrorHashes: new Set(),
    reportedHashes: new Set(),
    status: isConfigFailure ? "unsupported-option" : "error",
  };
};

const parseOxlintExecution = (
  execution: OxlintExecution,
  context: DiagnosticLookupContext,
): OxlintGroupResult => {
  const trimmed = execution.stdout.trim();
  const hasNormalExit =
    execution.signal == null &&
    (execution.exitCode === 0 || execution.exitCode === 1);
  if (!hasNormalExit || !trimmed.startsWith("{")) {
    return handleOxlintFailure(execution);
  }

  const parsed = oxlintOutputSchema.parse(JSON.parse(trimmed));
  if (parsed.number_of_files !== context.workspace.rows.length) {
    return {
      errorMessage: `Oxlint linted ${String(parsed.number_of_files)} of ${String(context.workspace.rows.length)} staged fixture files`,
      observedSourceModes: new Map(),
      parseErrorHashes: new Set(),
      reportedHashes: new Set(),
      status: "error",
    };
  }
  const { observedSourceModes, ruleDiagnostics } = extractSourceModeDiagnostics(
    parsed.diagnostics,
    (filename) => lookupDiagnosticHash(filename, context),
    context.sourceModeTracker,
  );
  const hashes = collectDiagnosticHashes(ruleDiagnostics, context);
  return {
    observedSourceModes,
    parseErrorHashes: hashes.parseErrorHashes,
    reportedHashes: hashes.reportedHashes,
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
    const sourceModeTracker = createPlainJsSourceModeTracker();
    for (const row of workspace.rows) {
      recordStagedPlainJsSourceMode(sourceModeTracker, {
        caseHash: row.testCase.caseHash,
        caseIndex: row.index,
        isPlainJsEligible:
          !isDefaultTs &&
          isPlainJsSourceModeCase(row.testCase, {
            eslintRuleId,
            isTypeAware: input.typeAware,
          }),
        relativePath: row.relativePath,
      });
    }
    const normalizedGlobals = normalizeRuleGlobals(firstCase.globals);
    const normalizedSettings = normalizeOxlintSettings(firstCase.settings);
    const ruleEntry = buildErrorRuleEntry(firstCase.options);
    const configObject = {
      categories: { correctness: "off" },
      env: { builtin: true, es2026: true },
      ...(normalizedGlobals != null && { globals: normalizedGlobals }),
      plugins: getOxlintPlugins(input.oxlintRuleId),
      rules: { [input.oxlintRuleId]: ruleEntry },
      ...(normalizedSettings != null && { settings: normalizedSettings }),
      ...buildSourceModeOxlintConfig(sourceModeTracker),
    };

    const configPath = path.join(workspace.directory, ".oxlintrc.json");
    await writeFile(configPath, JSON.stringify(configObject), "utf-8");

    const execution = await runOxlintProcess(
      configPath,
      workspace.directory,
      input,
    );
    return parseOxlintExecution(execution, {
      sourceModeTracker,
      workspace,
    });
  } finally {
    await workspace.cleanup();
  }
};
