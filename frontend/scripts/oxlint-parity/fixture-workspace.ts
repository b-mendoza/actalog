import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import type { FixtureTarget } from "./replay-scope.ts";
import type { CapturedCase, NonEmptyCapturedCases } from "./types.ts";

type NormalizedGlobalAccess = "writable" | "readonly" | "off";

interface StagedFixtureRow extends FixtureTarget {
  readonly caseDirectoryName: string;
  readonly fullPath: string;
  readonly index: number;
  readonly realPath: string;
}

export interface FixtureWorkspace {
  readonly cleanup: () => Promise<void>;
  readonly directory: string;
  readonly resolveRow: (filename: string) => StagedFixtureRow | undefined;
  readonly rows: readonly StagedFixtureRow[];
  readonly tsconfigPath: string | undefined;
}

const DEFAULT_TYPE_ROOTS = [
  path.resolve(import.meta.dirname, "../../node_modules/@types"),
];

const TYPE_AWARE_PROJECT_INCLUDE: readonly string[] = [
  "case-*/**/*.ts",
  "case-*/**/*.tsx",
  "case-*/**/*.mts",
  "case-*/**/*.cts",
  "case-*/**/*.js",
  "case-*/**/*.jsx",
  "case-*/**/*.mjs",
  "case-*/**/*.cjs",
];

const DEFAULT_TYPE_AWARE_COMPILER_OPTIONS: Readonly<Record<string, unknown>> = {
  allowJs: true,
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
  typeRoots: DEFAULT_TYPE_ROOTS,
};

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

export const normalizeRuleGlobals = (
  globals?: Readonly<Record<string, unknown>>,
): Record<string, NormalizedGlobalAccess> | undefined => {
  if (globals == null) {
    return undefined;
  }
  const normalized: Record<string, NormalizedGlobalAccess> = {};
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

export const buildErrorRuleEntry = (
  options: readonly unknown[],
): ["error", ...unknown[]] | "error" =>
  options.length > 0 ? ["error", ...options] : "error";

export const createFixtureWorkspace = async (options: {
  readonly cases: NonEmptyCapturedCases;
  readonly compilerOptions?: Readonly<Record<string, unknown>>;
  readonly parentDirectory?: string;
  readonly prefix: string;
  readonly resolveFixture: (testCase: CapturedCase) => FixtureTarget;
  readonly typeAware: boolean;
}): Promise<FixtureWorkspace> => {
  const directory = await mkdtemp(
    path.join(options.parentDirectory ?? os.tmpdir(), options.prefix),
  );
  const cleanup = async (): Promise<void> => {
    await rm(directory, { force: true, recursive: true });
  };

  try {
    const realDirectory = await realpath(directory);
    const tsconfigPath = options.typeAware
      ? path.join(directory, "tsconfig.json")
      : undefined;
    if (tsconfigPath != null) {
      await writeFile(
        tsconfigPath,
        JSON.stringify({
          compilerOptions: {
            ...DEFAULT_TYPE_AWARE_COMPILER_OPTIONS,
            ...options.compilerOptions,
            allowJs: true,
            moduleDetection: "force",
          },
          include: TYPE_AWARE_PROJECT_INCLUDE,
        }),
        "utf-8",
      );
    }

    const rowByPath = new Map<string, StagedFixtureRow>();
    const rows = await Promise.all(
      options.cases.map(async (testCase, index): Promise<StagedFixtureRow> => {
        const caseDirectoryName = `case-${String(index)}`;
        const target = options.resolveFixture(testCase);
        const { relativePath } = target;
        const fullPath = path.join(directory, caseDirectoryName, relativePath);
        const realPath = path.join(
          realDirectory,
          caseDirectoryName,
          relativePath,
        );
        await mkdir(path.dirname(fullPath), { recursive: true });
        await writeFile(fullPath, testCase.code, "utf-8");

        const row: StagedFixtureRow = {
          ...target,
          caseDirectoryName,
          fullPath,
          index,
          realPath,
        };
        rowByPath.set(realPath, row);
        rowByPath.set(fullPath, row);
        rowByPath.set(path.posix.join(caseDirectoryName, relativePath), row);
        return row;
      }),
    );

    const resolveRow = (filename: string): StagedFixtureRow | undefined =>
      rowByPath.get(filename) ??
      rowByPath.get(filename.replaceAll("\\", "/")) ??
      rowByPath.get(path.resolve(directory, filename));

    return {
      cleanup,
      directory,
      resolveRow,
      rows,
      tsconfigPath,
    };
  } catch (error: unknown) {
    await cleanup();
    throw error;
  }
};
