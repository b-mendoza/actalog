import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import {
  chmod,
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import process from "node:process";

import * as z from "zod";

import type { PluginAdapterId, SourceEntry } from "./types.ts";
import { acceptedDifferencesSchema, sourcesConfigSchema } from "./types.ts";

const FRONTEND_DIRECTORY = path.resolve(import.meta.dirname, "../..");
const CLI_TIMEOUT_MS = 60_000;
const EXECUTABLE_MODE = 0o755;
const JSON_INDENT = 2;
const TAR_BINARY = existsSync("/usr/bin/tar") ? "/usr/bin/tar" : "/bin/tar";
const EXCLUDED_NODE_MODULE_ENTRIES = new Set([".bin", ".cache"]);
const EXCLUDED_OXLINT_BIN = new Set(["oxlint"]);
const NO_EXCLUDED_ENTRIES = new Set<string>();

const pinnedCountDropSchema = z.object({
  actual: z.int(),
  expected: z.int(),
  plugin: z.string().trim(),
});
const pluginCoverageSchema = z.object({
  captured: z.int(),
  compared: z.int(),
  plugin: z.string().trim(),
});
const unsupportedGroupSchema = z.object({
  caseCount: z.int(),
  errorMessage: z.string().trim(),
  rule: z.string().trim(),
});
const unsupportedScopeSkipSchema = z.object({
  caseCount: z.int(),
  reason: z.string().trim(),
  rule: z.string().trim(),
  scope: z.string().trim(),
});
const ruleResultSchema = z.object({
  agreeCount: z.int(),
  findings: z.array(z.json()),
  matchingOptionComparedCount: z.int(),
  oxlintRuleId: z.string().trim(),
  skippedCount: z.int(),
  unsupportedOptionGroups: z.array(unsupportedGroupSchema),
  unsupportedScopeSkips: z.array(unsupportedScopeSkipSchema).optional(),
});
const evaluationSchema = z.object({
  pinnedCountDrops: z.array(pinnedCountDropSchema),
  shouldFail: z.boolean(),
  staleEntries: acceptedDifferencesSchema.shape.entries,
  zeroMatchingOptionCoverageRules: z.array(z.string().trim()),
});
const cliReportSchema = z.object({
  evaluation: evaluationSchema,
  pluginCoverage: z.array(pluginCoverageSchema),
  ruleResults: z.array(ruleResultSchema),
});

export type CliReport = z.output<typeof cliReportSchema>;

const linkDirectoryEntries = async (
  sourceDirectory: string,
  targetDirectory: string,
  excluded: ReadonlySet<string>,
): Promise<void> => {
  await mkdir(targetDirectory, { recursive: true });
  const entries = await readdir(sourceDirectory);
  await Promise.all(
    entries
      .filter((entry) => !excluded.has(entry))
      .map(async (entry) =>
        symlink(
          path.join(sourceDirectory, entry),
          path.join(targetDirectory, entry),
        ),
      ),
  );
};

export const createParityWorkspace = async (
  oxlintRules: Record<string, unknown>,
  options: {
    readonly onCleanup: (cleanup: () => Promise<void>) => void;
    readonly oxlintLauncherScript?: string;
  },
): Promise<string> => {
  const temporaryPrefix = path.join(os.tmpdir(), "oxlint-parity-cli-");
  const workspaceDirectory = await realpath(await mkdtemp(temporaryPrefix));
  options.onCleanup(async () =>
    rm(workspaceDirectory, { force: true, recursive: true }),
  );

  await writeFile(
    path.join(workspaceDirectory, "package.json"),
    JSON.stringify({ type: "module" }),
    "utf-8",
  );
  await writeFile(
    path.join(workspaceDirectory, ".oxlintrc.json"),
    JSON.stringify({ rules: oxlintRules }),
    "utf-8",
  );

  const scriptsDirectory = path.join(workspaceDirectory, "scripts");
  await mkdir(scriptsDirectory, { recursive: true });
  await cp(
    path.join(FRONTEND_DIRECTORY, "scripts/oxlint-parity.ts"),
    path.join(scriptsDirectory, "oxlint-parity.ts"),
  );
  await cp(
    path.join(FRONTEND_DIRECTORY, "scripts/oxlint-parity"),
    path.join(scriptsDirectory, "oxlint-parity"),
    {
      filter: (sourcePath) =>
        !sourcePath.endsWith(".test.ts") &&
        !sourcePath.endsWith("cli-test-workspace.ts"),
      recursive: true,
    },
  );

  const sourceNodeModules = path.join(FRONTEND_DIRECTORY, "node_modules");
  const targetNodeModules = path.join(workspaceDirectory, "node_modules");
  await linkDirectoryEntries(
    sourceNodeModules,
    targetNodeModules,
    EXCLUDED_NODE_MODULE_ENTRIES,
  );
  const targetBinDirectory = path.join(targetNodeModules, ".bin");
  await linkDirectoryEntries(
    path.join(sourceNodeModules, ".bin"),
    targetBinDirectory,
    options.oxlintLauncherScript == null
      ? NO_EXCLUDED_ENTRIES
      : EXCLUDED_OXLINT_BIN,
  );

  if (options.oxlintLauncherScript != null) {
    const oxlintPath = path.join(targetBinDirectory, "oxlint");
    await writeFile(oxlintPath, options.oxlintLauncherScript, "utf-8");
    await chmod(oxlintPath, EXECUTABLE_MODE);
  }

  return workspaceDirectory;
};

export const createRunTemporaryDirectory = async (
  onCleanup: (cleanup: () => Promise<void>) => void,
): Promise<string> => {
  const prefix = path.join(os.tmpdir(), "oxlint-parity-cli-tmp-");
  const created = await mkdtemp(prefix);
  const directory = await realpath(created);
  onCleanup(async () => rm(directory, { force: true, recursive: true }));
  return directory;
};

export const writeCachedUpstreamArchive = async (
  workspaceDirectory: string,
  pluginId: PluginAdapterId,
  files: Readonly<Record<string, string>>,
): Promise<{
  readonly sha256: string;
  readonly sourceEntry: SourceEntry;
  readonly tarballPath: string;
}> => {
  const buildDirectory = await mkdtemp(
    path.join(os.tmpdir(), "oxlint-parity-archive-"),
  );
  try {
    const archiveRoot = path.join(buildDirectory, pluginId);
    await mkdir(archiveRoot, { recursive: true });
    await Promise.all(
      Object.entries(files).map(async ([relativeFilePath, content]) => {
        const fullPath = path.join(archiveRoot, relativeFilePath);
        await mkdir(path.dirname(fullPath), { recursive: true });
        await writeFile(fullPath, content, "utf-8");
      }),
    );

    const stagedTarballPath = path.join(buildDirectory, `${pluginId}.tar.gz`);
    execFileSync(TAR_BINARY, [
      "-czf",
      stagedTarballPath,
      "-C",
      buildDirectory,
      pluginId,
    ]);
    const bytes = await readFile(stagedTarballPath);
    const sha256 = createHash("sha256").update(bytes).digest("hex");

    const sourcesPath = path.join(
      workspaceDirectory,
      "scripts/oxlint-parity/sources.json",
    );
    const sources = sourcesConfigSchema.parse(
      JSON.parse(await readFile(sourcesPath, "utf-8")),
    );
    const existing = sources.find((entry) => entry.id === pluginId);
    if (existing == null) {
      throw new Error(`Missing sources.json entry for plugin ${pluginId}`);
    }
    const sourceEntry: SourceEntry = { ...existing, sha256 };
    const updatedSources = sources.map((entry) =>
      entry.id === pluginId ? sourceEntry : entry,
    );
    await writeFile(
      sourcesPath,
      `${JSON.stringify(updatedSources, null, JSON_INDENT)}\n`,
      "utf-8",
    );

    const tarballPath = path.join(
      workspaceDirectory,
      "node_modules/.cache/oxlint-parity/tarballs",
      `${pluginId}-${sha256}.tar.gz`,
    );
    await mkdir(path.dirname(tarballPath), { recursive: true });
    await writeFile(tarballPath, bytes);
    return { sha256, sourceEntry, tarballPath };
  } finally {
    await rm(buildDirectory, { force: true, recursive: true });
  }
};

export const writeLegacyExtractedTree = async (
  workspaceDirectory: string,
  sourceEntry: SourceEntry,
  files: Readonly<Record<string, string>>,
): Promise<string> => {
  const sourceRoot = path.join(
    workspaceDirectory,
    "node_modules/.cache/oxlint-parity/sources",
    `${sourceEntry.id}-${sourceEntry.sha256}`,
  );
  await mkdir(sourceRoot, { recursive: true });
  await writeFile(
    path.join(sourceRoot, ".parity-sha256"),
    `${sourceEntry.sha256}\n`,
    "utf-8",
  );
  await Promise.all(
    Object.entries(files).map(async ([relativeFilePath, content]) => {
      const fullPath = path.join(sourceRoot, relativeFilePath);
      await mkdir(path.dirname(fullPath), { recursive: true });
      await writeFile(fullPath, content, "utf-8");
    }),
  );
  return sourceRoot;
};

export const offlineRuleArguments = (
  rule: string,
  reportPath: string,
): string[] => ["--offline", "--rule", rule, "--json", reportPath];

export const readCliReport = async (reportPath: string): Promise<CliReport> =>
  cliReportSchema.parse(JSON.parse(await readFile(reportPath, "utf-8")));

export const runParityProcess = async (
  workspaceDirectory: string,
  cliArguments: readonly string[],
  options: { readonly temporaryDirectory?: string } = {},
): Promise<{
  readonly exitCode: unknown;
  readonly stderr: string;
  readonly stdout: string;
}> => {
  const child = spawn(
    process.execPath,
    [
      path.join(workspaceDirectory, "scripts/oxlint-parity.ts"),
      ...cliArguments,
    ],
    {
      cwd: workspaceDirectory,
      ...(options.temporaryDirectory != null && {
        env: { ...process.env, TMPDIR: options.temporaryDirectory },
      }),
      signal: AbortSignal.timeout(CLI_TIMEOUT_MS),
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  const stdoutChunks: Buffer[] = [];
  const stderrChunks: Buffer[] = [];
  child.stdout.on("data", (chunk: Buffer) => {
    stdoutChunks.push(chunk);
  });
  child.stderr.on("data", (chunk: Buffer) => {
    stderrChunks.push(chunk);
  });
  const closeEvents: unknown[] = await once(child, "close");
  const [exitCode] = closeEvents;
  return {
    exitCode,
    stderr: Buffer.concat(stderrChunks).toString("utf-8"),
    stdout: Buffer.concat(stdoutChunks).toString("utf-8"),
  };
};
