import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import process from "node:process";

import * as z from "zod";

import type { CapturedCase } from "./types.ts";
import { TYPE_AWARE_PROJECT_INCLUDE } from "./types.ts";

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
});

const tsconfigBaseSchema = z.object({
  compilerOptions: z.record(z.string().min(1), z.json()).optional(),
});

const DEFAULT_COMPILER_OPTIONS: Readonly<Record<string, unknown>> = {
  esModuleInterop: true,
  experimentalDecorators: true,
  jsx: "preserve",
  lib: ["es2015", "es2017", "esnext", "dom"],
  module: "commonjs",
  moduleDetection: "force",
  noEmit: true,
  skipLibCheck: true,
  strict: true,
  target: "es2022",
};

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

const KNOWN_EXTENSIONS = new Set([
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
]);

const WRITABLE_GLOBAL_VALUES = new Set<unknown>([
  true,
  "writable",
  "writeable",
]);
const READONLY_GLOBAL_VALUES = new Set<unknown>([
  false,
  "readonly",
  "readable",
]);

export interface OxlintGroupInput {
  readonly cases: readonly CapturedCase[];
  readonly defaultTs?: boolean;
  readonly fixtureTsconfigBase?: string;
  readonly globals?: Readonly<Record<string, unknown>>;
  readonly options: readonly unknown[];
  readonly oxlintRuleId: string;
  readonly settings?: Readonly<Record<string, unknown>>;
  readonly typeAware: boolean;
}

export interface OxlintGroupResult {
  readonly errorMessage?: string;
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

const isTsRule = (rule: string): boolean =>
  rule.startsWith("typescript/") ||
  rule.startsWith("vitest/") ||
  rule.startsWith("import/");

const isJsxRule = (rule: string): boolean =>
  rule.startsWith("jsx-a11y/") || rule.startsWith("react/");

const inferJsExtension = (sourceType: CapturedCase["sourceType"]): string => {
  if (sourceType === "commonjs") {
    return ".cjs";
  }
  return sourceType === "module" ? ".mjs" : ".js";
};

const inferExtension = (
  testCase: CapturedCase,
  flags: { readonly isDefaultTs: boolean; readonly isTypeAware: boolean },
): string => {
  const isTs =
    flags.isTypeAware || flags.isDefaultTs || isTsRule(testCase.rule);
  const isJsx = testCase.jsx === true || isJsxRule(testCase.rule);
  if (isTs) {
    return isJsx ? ".tsx" : ".ts";
  }
  return isJsx ? ".jsx" : inferJsExtension(testCase.sourceType);
};

const sanitizeRelativeFilename = (
  testCase: CapturedCase,
  flags: { readonly isDefaultTs: boolean; readonly isTypeAware: boolean },
): string => {
  const defaultExtension = inferExtension(testCase, flags);
  const fallbackName = testCase.rule.startsWith("vitest/")
    ? `case.test${defaultExtension}`
    : `case${defaultExtension}`;
  if (testCase.filename == null || testCase.filename.length === 0) {
    return fallbackName;
  }
  const segments = testCase.filename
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
  if (!KNOWN_EXTENSIONS.has(extension)) {
    segments[segments.length - 1] = `${last}${defaultExtension}`;
  }
  return segments.join("/");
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

const normalizeOxlintGlobals = (
  globals?: Readonly<Record<string, unknown>>,
): Record<string, string> | undefined => {
  if (globals == null) {
    return undefined;
  }
  const normalized: Record<string, string> = {};
  for (const [name, value] of Object.entries(globals)) {
    if (WRITABLE_GLOBAL_VALUES.has(value)) {
      normalized[name] = "writable";
    } else if (READONLY_GLOBAL_VALUES.has(value)) {
      normalized[name] = "readonly";
    } else if (value === "off") {
      normalized[name] = "off";
    }
  }
  return Object.keys(normalized).length > 0 ? normalized : undefined;
};

const writeTypeAwareTsconfig = async (
  temporaryDirectory: string,
  fixtureTsconfigBase?: string,
): Promise<void> => {
  const baseCompilerOptions =
    fixtureTsconfigBase == null
      ? DEFAULT_COMPILER_OPTIONS
      : (tsconfigBaseSchema.parse(JSON.parse(fixtureTsconfigBase))
          .compilerOptions ?? DEFAULT_COMPILER_OPTIONS);

  await writeFile(
    path.join(temporaryDirectory, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        ...baseCompilerOptions,
        moduleDetection: "force",
      },
      include: TYPE_AWARE_PROJECT_INCLUDE,
    }),
    "utf-8",
  );
};

const writeCaseFiles = async (
  temporaryDirectory: string,
  input: OxlintGroupInput,
): Promise<Map<string, string>> => {
  const fileToHash = new Map<string, string>();
  const realTemporaryDirectory = await realpath(temporaryDirectory);

  if (input.typeAware) {
    await writeTypeAwareTsconfig(temporaryDirectory, input.fixtureTsconfigBase);
  }

  const flags = {
    isDefaultTs: input.defaultTs === true,
    isTypeAware: input.typeAware,
  };
  await Promise.all(
    input.cases.map(async (testCase, index) => {
      const caseDirectoryName = `case-${String(index)}`;
      const relativePath = sanitizeRelativeFilename(testCase, flags);
      const fullPath = path.join(
        temporaryDirectory,
        caseDirectoryName,
        relativePath,
      );
      await mkdir(path.dirname(fullPath), { recursive: true });
      await writeFile(fullPath, testCase.code, "utf-8");

      fileToHash.set(
        path.join(realTemporaryDirectory, caseDirectoryName, relativePath),
        testCase.caseHash,
      );
      fileToHash.set(fullPath, testCase.caseHash);
      fileToHash.set(
        path.posix.join(caseDirectoryName, relativePath),
        testCase.caseHash,
      );
    }),
  );

  return fileToHash;
};

interface DiagnosticLookupContext {
  readonly fileToHash: ReadonlyMap<string, string>;
  readonly temporaryDirectory: string;
}

const lookupDiagnosticHash = (
  filename: string,
  context: DiagnosticLookupContext,
): string | undefined =>
  context.fileToHash.get(filename) ??
  context.fileToHash.get(filename.replaceAll("\\", "/")) ??
  context.fileToHash.get(path.resolve(context.temporaryDirectory, filename));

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

const handleOxlintFailure = (execution: OxlintExecution): OxlintGroupResult => {
  const detail = `${execution.stdout}\n${execution.stderr}`.trim();
  const isConfigFailure =
    execution.signal == null &&
    execution.exitCode === 1 &&
    (detail.includes("Failed to parse oxlint configuration") ||
      detail.includes("Invalid configuration for rule"));
  const termination =
    execution.signal == null
      ? `exit code ${String(execution.exitCode)}`
      : `signal ${execution.signal}`;
  const suffix = detail.length > 0 ? `: ${detail}` : " without JSON output";
  return {
    errorMessage: isConfigFailure
      ? detail
      : `Oxlint ended with ${termination}${suffix}`,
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
  const hashes = collectDiagnosticHashes(parsed.diagnostics, context);
  return {
    parseErrorHashes: hashes.parseErrorHashes,
    reportedHashes: hashes.reportedHashes,
    status: "ok",
  };
};

const runOxlintProcess = async (
  configPath: string,
  temporaryDirectory: string,
  isTypeAware: boolean,
): Promise<OxlintExecution> => {
  const cliArguments = ["--config", configPath, "--format", "json"];
  if (isTypeAware) {
    cliArguments.push("--type-aware");
  }
  cliArguments.push(temporaryDirectory);

  const child = spawn(OXLINT_BIN, cliArguments, {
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
  const stdoutChunks: Buffer[] = [];
  const stderrChunks: Buffer[] = [];
  child.stdout.on("data", (chunk: Buffer) => {
    stdoutChunks.push(chunk);
  });
  child.stderr.on("data", (chunk: Buffer) => {
    stderrChunks.push(chunk);
  });
  await once(child, "close");

  return {
    exitCode: child.exitCode,
    signal: child.signalCode,
    stderr: Buffer.concat(stderrChunks).toString("utf-8"),
    stdout: Buffer.concat(stdoutChunks).toString("utf-8"),
  };
};

export const runOxlintOnGroup = async (
  input: OxlintGroupInput,
): Promise<OxlintGroupResult> => {
  if (input.cases.length === 0) {
    return {
      parseErrorHashes: new Set(),
      reportedHashes: new Set(),
      status: "ok",
    };
  }

  const temporaryDirectory = await mkdtemp(
    path.join(os.tmpdir(), "oxlint-parity-run-"),
  );
  try {
    const fileToHash = await writeCaseFiles(temporaryDirectory, input);
    const normalizedGlobals = normalizeOxlintGlobals(input.globals);
    const normalizedSettings = normalizeOxlintSettings(input.settings);
    const ruleEntry: unknown =
      input.options.length > 0 ? ["error", ...input.options] : "error";
    const configObject = {
      categories: { correctness: "off" },
      env: { builtin: true, es2026: true },
      ...(normalizedGlobals != null && { globals: normalizedGlobals }),
      plugins: getOxlintPlugins(input.oxlintRuleId),
      rules: { [input.oxlintRuleId]: ruleEntry },
      ...(normalizedSettings != null && { settings: normalizedSettings }),
    };

    const configPath = path.join(temporaryDirectory, ".oxlintrc.json");
    await writeFile(configPath, JSON.stringify(configObject), "utf-8");

    const execution = await runOxlintProcess(
      configPath,
      temporaryDirectory,
      input.typeAware,
    );
    return parseOxlintExecution(execution, {
      fileToHash,
      temporaryDirectory,
    });
  } finally {
    await rm(temporaryDirectory, { force: true, recursive: true });
  }
};
