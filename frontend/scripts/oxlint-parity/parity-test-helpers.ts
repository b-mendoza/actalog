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

import { expect, vi } from "vitest";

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
