import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import {
  chmod,
  copyFile,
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
import { buffer, text } from "node:stream/consumers";

import { expect, vi } from "vitest";

import { PLUGIN_ADAPTERS } from "./adapters.ts";
import type { ParityReport } from "./comparator.ts";
import * as comparator from "./comparator.ts";
import { runParityHarness } from "./engine.ts";
import { parseEnabledNativeRules } from "./oxlint-config.ts";
import * as oxlintRunner from "./oxlint-runner.ts";
import * as recorder from "./recorder.ts";
import type {
  AcceptedDifferences,
  CapturedCase,
  OxlintCaseOutcome,
  PluginAdapterId,
  SourceEntry,
} from "./types.ts";

const EXECUTABLE_MODE = 0o755;
const EMPTY_ACCEPTED_DIFFERENCES: AcceptedDifferences = {
  entries: [],
  pinnedCounts: {},
};
const COMMAND_TIMEOUT_MS = 25_000;
const PARITY_DIRECTORY = import.meta.dirname;
const FRONTEND_DIRECTORY = path.resolve(PARITY_DIRECTORY, "../..");
const FRONTEND_NODE_MODULES = path.join(FRONTEND_DIRECTORY, "node_modules");
const FRONTEND_BIN_DIRECTORY = path.join(FRONTEND_NODE_MODULES, ".bin");
const TAR_BINARY = existsSync("/usr/bin/tar") ? "/usr/bin/tar" : "/bin/tar";
const COMMONJS_PACKAGE_JSON = '{"type":"commonjs"}\n';
const PARITY_ENTRY_RELATIVE_PATH = "scripts/oxlint-parity.ts";
const PARITY_ISOLATED_DIRECTORIES = [
  "app/node_modules",
  "app/node_modules/.cache",
  "app/node_modules/.bin",
] as const;

export type PluginSourceFiles = Readonly<
  Partial<Record<PluginAdapterId, Readonly<Record<string, string>>>>
>;

interface AsyncSpySnapshot<
  TValue extends readonly CapturedCase[] | readonly OxlintCaseOutcome[] | null,
> {
  readonly calls: readonly unknown[];
  readonly results: ReadonlyArray<{ readonly type: string }>;
  readonly settledResults: ReadonlyArray<
    | { readonly type: "fulfilled"; readonly value: TValue }
    | { readonly type: "incomplete" | "rejected"; readonly value: unknown }
  >;
}

interface CompareSpySnapshot {
  readonly calls: ReadonlyArray<readonly [CapturedCase, ...unknown[]]>;
  readonly results: ReadonlyArray<
    | { readonly type: "incomplete" | "throw"; readonly value: unknown }
    | { readonly type: "return"; readonly value: boolean }
  >;
}

const readFulfilled = <
  TValue extends readonly CapturedCase[] | readonly OxlintCaseOutcome[] | null,
>(
  snapshot: AsyncSpySnapshot<TValue>,
): TValue[] => {
  expect(snapshot.results).toHaveLength(snapshot.calls.length);
  expect(snapshot.settledResults).toHaveLength(snapshot.calls.length);
  for (const result of snapshot.results) {
    expect.assert(result.type === "return");
  }
  return snapshot.settledResults.map((result) => {
    expect.assert(result.type === "fulfilled");
    return result.value;
  });
};

const readCompared = (snapshot: CompareSpySnapshot): CapturedCase[] => {
  expect(snapshot.results).toHaveLength(snapshot.calls.length);
  const compared: CapturedCase[] = [];
  for (const [index, [testCase]] of snapshot.calls.entries()) {
    const result = snapshot.results[index];
    expect.assert(result?.type === "return");
    if (result.value) {
      compared.push(testCase);
    }
  }
  return compared;
};

export const clean = (uncoveredCount: number): ParityReport => ({
  shouldFail: false,
  text: `Stale accepted-difference entries: 0\nRules with zero matching-option coverage: ${String(uncoveredCount)}`,
});

export const observeReplay = () => {
  const captureSpy = vi.spyOn(recorder, "captureFromFiles");
  const oxlintSpy = vi.spyOn(oxlintRunner, "runOxlintOnGroup");
  const canCompareSpy = vi.spyOn(comparator, "canCompareCase");

  return () => {
    const raw: readonly CapturedCase[] = readFulfilled<readonly CapturedCase[]>(
      captureSpy.mock,
    ).flat();
    const groups = oxlintSpy.mock.calls.map(([input]) => input.cases);
    const outcomes = readFulfilled<readonly OxlintCaseOutcome[] | null>(
      oxlintSpy.mock,
    );
    const compared: readonly CapturedCase[] = readCompared(canCompareSpy.mock);
    captureSpy.mockClear();
    oxlintSpy.mockClear();
    canCompareSpy.mockClear();
    return { compared, groups, outcomes, raw };
  };
};

export const createTemporaryDirectory = async (
  prefix: string,
  onCleanup: (cleanup: () => Promise<void>) => void,
): Promise<string> => {
  const created = await mkdtemp(path.join(os.tmpdir(), prefix));
  const directory = await realpath(created);
  onCleanup(async () => rm(directory, { force: true, recursive: true }));
  return directory;
};

export const createOxlintLauncher = async (
  script: string,
  onCleanup: (cleanup: () => Promise<void>) => void,
): Promise<string> => {
  const directory = await createTemporaryDirectory(
    "oxlint-parity-bin-",
    onCleanup,
  );
  const launcherPath = path.join(directory, "oxlint");
  await writeFile(launcherPath, script, "utf-8");
  await chmod(launcherPath, EXECUTABLE_MODE);
  return launcherPath;
};

const writeSourceTree = async (
  sourceRoot: string,
  files: Readonly<Record<string, string>>,
): Promise<void> => {
  await Promise.all(
    Object.entries(files).map(async ([relativeFilePath, content]) => {
      const fullPath = path.join(sourceRoot, relativeFilePath);
      await mkdir(path.dirname(fullPath), { recursive: true });
      await writeFile(fullPath, content, "utf-8");
    }),
  );
};

export const runInProcessParity = async (input: {
  readonly acceptedDifferences?: AcceptedDifferences;
  readonly filesByPlugin?: PluginSourceFiles;
  readonly oxlintBin?: string;
  readonly rules: Readonly<Record<string, unknown>>;
  readonly stagingRoot?: string;
}): Promise<ParityReport> =>
  runParityHarness({
    acceptedDifferences:
      input.acceptedDifferences ?? EMPTY_ACCEPTED_DIFFERENCES,
    ...(input.oxlintBin != null && { oxlintBin: input.oxlintBin }),
    prepareSource: async (entry: SourceEntry) => {
      const parent = input.stagingRoot ?? os.tmpdir();
      const sourceRoot = await realpath(
        await mkdtemp(path.join(parent, `oxlint-parity-${entry.id}-`)),
      );
      await writeSourceTree(sourceRoot, input.filesByPlugin?.[entry.id] ?? {});
      return {
        cleanup: async () => rm(sourceRoot, { force: true, recursive: true }),
        sourceRoot,
      };
    },
    rules: parseEnabledNativeRules({ rules: input.rules }),
  });

const writeJsonFile = async (filePath: string, value: unknown): Promise<void> =>
  writeFile(filePath, JSON.stringify(value), "utf-8");

const assertSafeParityDirectory = async (
  canonicalRoot: string,
  relativeName: string,
): Promise<void> => {
  const expected = path.join(canonicalRoot, relativeName);
  if ((await realpath(expected)) !== expected) {
    throw new Error(`unsafe parity directory: ${relativeName}`);
  }
};

const assertParityDirectoriesSafe = async (
  canonicalRoot: string,
): Promise<void> => {
  await Promise.all(
    PARITY_ISOLATED_DIRECTORIES.map(async (name) =>
      assertSafeParityDirectory(canonicalRoot, name),
    ),
  );
};

const copyParityAppSources = async (appRoot: string): Promise<void> => {
  const appParityRoot = path.join(appRoot, "scripts/oxlint-parity");
  await mkdir(appParityRoot, { recursive: true });
  const parityEntries = await readdir(PARITY_DIRECTORY);
  const files = parityEntries.filter(
    (name) =>
      name.endsWith(".ts") &&
      !name.endsWith(".test.ts") &&
      name !== "parity-test-helpers.ts",
  );
  await Promise.all([
    copyFile(
      path.join(FRONTEND_DIRECTORY, "package.json"),
      path.join(appRoot, "package.json"),
    ),
    copyFile(
      path.join(FRONTEND_DIRECTORY, PARITY_ENTRY_RELATIVE_PATH),
      path.join(appRoot, PARITY_ENTRY_RELATIVE_PATH),
    ),
    ...files.map(async (name) =>
      copyFile(
        path.join(PARITY_DIRECTORY, name),
        path.join(appParityRoot, name),
      ),
    ),
  ]);
};

const createTarballBytes = async (
  inputsRoot: string,
  adapterId: PluginAdapterId,
): Promise<Buffer> => {
  const child = spawn(TAR_BINARY, ["-czf", "-", "-C", inputsRoot, adapterId], {
    signal: AbortSignal.timeout(COMMAND_TIMEOUT_MS),
    stdio: ["ignore", "pipe", "pipe"],
  });
  const [stdout, stderr] = await Promise.all([
    buffer(child.stdout),
    text(child.stderr),
    once(child, "close"),
  ]);
  if (child.exitCode !== 0) {
    throw new Error(
      `tar failed for ${adapterId} (${String(child.exitCode)}): ${stderr.trim()}`,
    );
  }
  return stdout;
};

const seedParityArchives = async (
  canonicalRoot: string,
  files: PluginSourceFiles,
) => {
  await assertParityDirectoriesSafe(canonicalRoot);
  const inputsRoot = path.join(canonicalRoot, "inputs");
  const built = await Promise.all(
    PLUGIN_ADAPTERS.filter((adapter) => files[adapter.id] != null).map(
      async (adapter) => {
        const adapterRoot = path.join(inputsRoot, adapter.id);
        await mkdir(adapterRoot, { recursive: true });
        const adapterFiles = files[adapter.id];
        if (adapterFiles != null) {
          await writeSourceTree(adapterRoot, adapterFiles);
        }
        const bytes = await createTarballBytes(inputsRoot, adapter.id);
        const sha256 = createHash("sha256").update(bytes).digest("hex");
        return {
          bytes,
          entry: { id: adapter.id, ref: "one", repo: "example/source", sha256 },
          fileName: `${adapter.id}-${sha256}.tar.gz`,
        };
      },
    ),
  );

  const seededTarballs = new Map<string, Buffer>();
  if (built.length > 0) {
    const tarballsRoot = path.join(
      canonicalRoot,
      "app/node_modules/.cache/oxlint-parity/tarballs",
    );
    await mkdir(tarballsRoot, { recursive: true });
    await Promise.all(
      built.map(async ({ bytes, fileName }) => {
        seededTarballs.set(fileName, bytes);
        await writeFile(path.join(tarballsRoot, fileName), bytes);
      }),
    );
  }
  return { generatedSources: built.map((item) => item.entry), seededTarballs };
};

const isParityCacheIntact = async (
  cacheRoot: string,
  seededTarballs: ReadonlyMap<string, Buffer>,
): Promise<boolean> => {
  const top = await readdir(cacheRoot);
  if (seededTarballs.size === 0) {
    return top.length === 0;
  }
  if (top.length !== 1 || top[0] !== "oxlint-parity") {
    return false;
  }
  const parityEntries = await readdir(path.join(cacheRoot, "oxlint-parity"));
  if (parityEntries.length !== 1 || parityEntries[0] !== "tarballs") {
    return false;
  }
  const tarballsRoot = path.join(cacheRoot, "oxlint-parity/tarballs");
  const tarballEntries = await readdir(tarballsRoot);
  if (tarballEntries.length !== seededTarballs.size) {
    return false;
  }
  const checks = await Promise.all(
    tarballEntries.map(async (name) => {
      const expected = seededTarballs.get(name);
      if (expected == null) {
        return false;
      }
      const actual = await readFile(path.join(tarballsRoot, name));
      return actual.equals(expected);
    }),
  );
  return checks.every(Boolean);
};

export const runParityCommand = async (input: {
  readonly accepted: AcceptedDifferences;
  readonly config: Readonly<Record<string, unknown>>;
  readonly files: PluginSourceFiles;
  readonly onCleanup: Parameters<typeof createTemporaryDirectory>[1];
  readonly oxlintLauncher?: string;
  readonly sources?: readonly SourceEntry[];
}) => {
  const canonicalRoot = await createTemporaryDirectory(
    "oxlint-parity-cmd-",
    input.onCleanup,
  );
  const appRoot = path.join(canonicalRoot, "app");
  const stagingRoot = path.join(canonicalRoot, "tmp");
  const appNodeModules = path.join(appRoot, "node_modules");
  const cacheRoot = path.join(appNodeModules, ".cache");
  const binRoot = path.join(appNodeModules, ".bin");

  await Promise.all([
    mkdir(path.join(canonicalRoot, "inputs"), { recursive: true }),
    mkdir(stagingRoot, { recursive: true }),
    writeFile(
      path.join(canonicalRoot, "package.json"),
      COMMONJS_PACKAGE_JSON,
      "utf-8",
    ),
    copyParityAppSources(appRoot),
  ]);

  await mkdir(appNodeModules);
  await assertSafeParityDirectory(canonicalRoot, "app/node_modules");
  await Promise.all([mkdir(cacheRoot), mkdir(binRoot)]);
  await assertParityDirectoriesSafe(canonicalRoot);
  const installedEntries = await readdir(FRONTEND_NODE_MODULES);
  const dependencyNames = installedEntries.filter(
    (entry) => !entry.startsWith("."),
  );
  await Promise.all(
    dependencyNames.map(async (entry) =>
      symlink(
        path.join(FRONTEND_NODE_MODULES, entry),
        path.join(appNodeModules, entry),
      ),
    ),
  );

  const { generatedSources, seededTarballs } = await seedParityArchives(
    canonicalRoot,
    input.files,
  );
  const appParityRoot = path.join(appRoot, "scripts/oxlint-parity");
  await Promise.all([
    writeJsonFile(
      path.join(appParityRoot, "sources.json"),
      input.sources ?? generatedSources,
    ),
    writeJsonFile(
      path.join(appParityRoot, "accepted-differences.json"),
      input.accepted,
    ),
    writeJsonFile(path.join(appRoot, ".oxlintrc.json"), input.config),
  ]);

  await assertParityDirectoriesSafe(canonicalRoot);
  const oxlintTarget =
    input.oxlintLauncher == null
      ? path.join(FRONTEND_BIN_DIRECTORY, "oxlint")
      : await createOxlintLauncher(input.oxlintLauncher, input.onCleanup);
  await Promise.all([
    symlink(
      path.join(FRONTEND_BIN_DIRECTORY, "tsgolint"),
      path.join(binRoot, "tsgolint"),
    ),
    symlink(oxlintTarget, path.join(binRoot, "oxlint")),
  ]);

  const child = spawn(
    process.execPath,
    [
      "--permission",
      "--allow-child-process",
      "--allow-fs-read=*",
      `--allow-fs-write=${canonicalRoot}`,
      "--allow-addons",
      PARITY_ENTRY_RELATIVE_PATH,
    ],
    {
      cwd: appRoot,
      env: {
        PATH: `${path.dirname(process.execPath)}:/bin:/usr/bin`,
        TMPDIR: stagingRoot,
      },
      signal: AbortSignal.timeout(COMMAND_TIMEOUT_MS),
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  const [stdout, stderr] = await Promise.all([
    text(child.stdout),
    text(child.stderr),
    once(child, "close"),
  ]);
  const [staging, cacheIntact] = await Promise.all([
    readdir(stagingRoot),
    isParityCacheIntact(cacheRoot, seededTarballs),
  ]);
  return {
    cacheIntact,
    code: child.exitCode,
    signal: child.signalCode,
    staging,
    stderr,
    stdout,
  };
};
