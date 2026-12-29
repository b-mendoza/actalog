import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import {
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
import { text } from "node:stream/consumers";
import { isDeepStrictEqual } from "node:util";

import { PLUGIN_ADAPTERS } from "./adapters.ts";
import type {
  AcceptedDifferences,
  PluginAdapterId,
  SourceEntry,
} from "./types.ts";

const EXECUTABLE_MODE = 0o755;
const COMMAND_TIMEOUT_MS = 25_000;
const FRONTEND_DIRECTORY = path.resolve(import.meta.dirname, "../..");
const FRONTEND_NODE_MODULES = path.join(FRONTEND_DIRECTORY, "node_modules");
const FRONTEND_BIN_DIRECTORY = path.join(FRONTEND_NODE_MODULES, ".bin");
const TAR_BINARY = existsSync("/usr/bin/tar") ? "/usr/bin/tar" : "/bin/tar";
const COMMONJS_PACKAGE_JSON = '{"type":"commonjs"}\n';
const PARITY_DIRECTORY = "scripts/oxlint-parity";
const PARITY_ENTRY_RELATIVE_PATH = `${PARITY_DIRECTORY}.ts`;
const PARITY_APP_FILES = [
  "package.json",
  PARITY_ENTRY_RELATIVE_PATH,
  PARITY_DIRECTORY,
];

type OnCleanup = (cleanup: () => Promise<void>) => void;
type PluginSourceFiles = Readonly<
  Partial<Record<PluginAdapterId, Readonly<Record<string, string>>>>
>;

export const createTemporaryDirectory = async (
  prefix: string,
  onCleanup: OnCleanup,
): Promise<string> => {
  const created = await mkdtemp(path.join(os.tmpdir(), prefix));
  const directory = await realpath(created);
  onCleanup(async () => rm(directory, { force: true, recursive: true }));
  return directory;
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

const seedParityArchives = async (
  canonicalRoot: string,
  files: PluginSourceFiles,
) => {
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
        const bytes = execFileSync(
          TAR_BINARY,
          ["-czf", "-", "-C", inputsRoot, adapter.id],
          { timeout: COMMAND_TIMEOUT_MS },
        );
        const sha256 = createHash("sha256").update(bytes).digest("hex");
        return {
          bytes,
          entry: { id: adapter.id, ref: "one", repo: "example/source", sha256 },
          fileName: `${adapter.id}-${sha256}.tar.gz`,
        };
      },
    ),
  );

  if (built.length > 0) {
    const tarballsRoot = path.join(
      canonicalRoot,
      "app/node_modules/.cache/oxlint-parity/tarballs",
    );
    await mkdir(tarballsRoot, { recursive: true });
    await Promise.all(
      built.map(async ({ bytes, fileName }) => {
        await writeFile(path.join(tarballsRoot, fileName), bytes);
      }),
    );
  }
  return built.map((item) => item.entry);
};

const snapshotCache = async (cacheRoot: string) => {
  const entries = await readdir(cacheRoot, {
    recursive: true,
    withFileTypes: true,
  });
  const contents = await Promise.all(
    entries.map(async (entry) => {
      const file = path.join(entry.parentPath, entry.name);
      return [file, entry.isDirectory() ? null : await readFile(file)] as const;
    }),
  );
  return new Map(contents);
};

export const runParityCommand = async (input: {
  readonly accepted: AcceptedDifferences;
  readonly config: Readonly<Record<string, unknown>>;
  readonly files: PluginSourceFiles;
  readonly onCleanup: OnCleanup;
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
    mkdir(stagingRoot),
    mkdir(cacheRoot, { recursive: true }),
    mkdir(binRoot, { recursive: true }),
    writeFile(path.join(canonicalRoot, "package.json"), COMMONJS_PACKAGE_JSON),
    ...PARITY_APP_FILES.map(async (name) =>
      cp(path.join(FRONTEND_DIRECTORY, name), path.join(appRoot, name), {
        recursive: true,
      }),
    ),
  ]);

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

  const generatedSources = await seedParityArchives(canonicalRoot, input.files);
  const appParityRoot = path.join(appRoot, PARITY_DIRECTORY);
  const oxlintBin = path.join(binRoot, "oxlint");
  await Promise.all([
    writeFile(
      path.join(appParityRoot, "sources.json"),
      JSON.stringify(input.sources ?? generatedSources),
    ),
    writeFile(
      path.join(appParityRoot, "accepted-differences.json"),
      JSON.stringify(input.accepted),
    ),
    writeFile(
      path.join(appRoot, ".oxlintrc.json"),
      JSON.stringify(input.config),
    ),
    symlink(
      path.join(FRONTEND_BIN_DIRECTORY, "tsrs-lint"),
      path.join(binRoot, "tsrs-lint"),
    ),
    input.oxlintLauncher == null
      ? symlink(path.join(FRONTEND_BIN_DIRECTORY, "oxlint"), oxlintBin)
      : writeFile(oxlintBin, input.oxlintLauncher, { mode: EXECUTABLE_MODE }),
  ]);

  const cacheBefore = await snapshotCache(cacheRoot);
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
  const [staging, cacheAfter] = await Promise.all([
    readdir(stagingRoot),
    snapshotCache(cacheRoot),
  ]);
  return {
    cacheIntact: isDeepStrictEqual(cacheBefore, cacheAfter),
    code: child.exitCode,
    signal: child.signalCode,
    staging,
    stderr,
    stdout,
  };
};
