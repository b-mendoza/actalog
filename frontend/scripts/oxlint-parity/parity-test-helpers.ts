import {
  chmod,
  mkdir,
  mkdtemp,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import type { ParityRunOutput } from "./engine.ts";
import { runParityHarness } from "./engine.ts";
import { parseEnabledNativeRules } from "./oxlint-config.ts";
import type {
  AcceptedDifferences,
  PluginAdapterId,
  SourceEntry,
} from "./types.ts";

const EXECUTABLE_MODE = 0o755;
const EMPTY_ACCEPTED_DIFFERENCES: AcceptedDifferences = {
  entries: [],
  pinnedCounts: {},
};

export type PluginSourceFiles = Readonly<
  Partial<Record<PluginAdapterId, Readonly<Record<string, string>>>>
>;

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
}): Promise<ParityRunOutput> =>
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
