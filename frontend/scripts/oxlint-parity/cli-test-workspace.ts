import { spawn } from "node:child_process";
import { once } from "node:events";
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

import { loadSourcesConfig } from "./sources.ts";
import type { PluginAdapterId } from "./types.ts";

const FRONTEND_DIRECTORY = path.resolve(import.meta.dirname, "../..");
const CLI_TIMEOUT_MS = 60_000;
const EXECUTABLE_MODE = 0o755;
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
  unsupportedOptionGroups: z.array(unsupportedGroupSchema),
  unsupportedScopeSkips: z.array(unsupportedScopeSkipSchema).optional(),
});
const evaluationSchema = z.object({
  pinnedCountDrops: z.array(pinnedCountDropSchema),
  shouldFail: z.boolean(),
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

export const writeCachedUpstreamRuleFile = async (
  workspaceDirectory: string,
  pluginId: PluginAdapterId,
  fileSpec: readonly [string, string],
): Promise<{ readonly filePath: string; readonly sourceRoot: string }> => {
  const [relativeFilePath, content] = fileSpec;
  const sourceEntry = loadSourcesConfig().find(
    (entry) => entry.id === pluginId,
  );
  if (sourceEntry == null) {
    throw new Error(`Missing sources.json entry for plugin ${pluginId}`);
  }
  const sourceRoot = path.join(
    workspaceDirectory,
    "node_modules/.cache/oxlint-parity/sources",
    `${sourceEntry.id}-${sourceEntry.sha256}`,
  );
  const filePath = path.join(sourceRoot, relativeFilePath);
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(
    path.join(sourceRoot, ".parity-sha256"),
    `${sourceEntry.sha256}\n`,
    "utf-8",
  );
  await writeFile(filePath, content, "utf-8");
  return { filePath, sourceRoot };
};

export const readCliReport = async (reportPath: string): Promise<CliReport> =>
  cliReportSchema.parse(JSON.parse(await readFile(reportPath, "utf-8")));

export const runParityProcess = async (
  workspaceDirectory: string,
  cliArguments: readonly string[],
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
