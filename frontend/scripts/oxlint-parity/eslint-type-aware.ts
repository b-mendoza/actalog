import { realpathSync } from "node:fs";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

import type { Linter } from "eslint";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import * as z from "zod";

import type { CapturedCase } from "./types.ts";
import { TYPE_AWARE_PROJECT_INCLUDE } from "./types.ts";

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

const tsconfigBaseSchema = z.object({
  compilerOptions: z.record(z.string().min(1), z.json()).optional(),
});

const FRONTEND_DIRECTORY = path.resolve(import.meta.dirname, "../..");

const skipClearCaches = (): void => {
  // The parser does not provide a cache-clearing function.
};

const loadTsParserClearCaches = (): (() => void) => {
  try {
    const requireFromTsEslint = createRequire(
      realpathSync(
        path.join(
          FRONTEND_DIRECTORY,
          "node_modules/typescript-eslint/package.json",
        ),
      ),
    );
    const loaded: unknown = requireFromTsEslint("@typescript-eslint/parser");
    if (
      typeof loaded === "object" &&
      loaded != null &&
      "clearCaches" in loaded &&
      typeof loaded.clearCaches === "function"
    ) {
      const clearFunction = loaded.clearCaches;
      return () => {
        Reflect.apply(clearFunction, undefined, []);
      };
    }
    return skipClearCaches;
  } catch {
    return skipClearCaches;
  }
};

const clearTsParserCaches = loadTsParserClearCaches();

const sanitizeRelativeTsPath = (testCase: CapturedCase): string => {
  const fallback = testCase.jsx === true ? "case.tsx" : "case.ts";
  if (testCase.filename == null || testCase.filename.length === 0) {
    return fallback;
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
    return fallback;
  }
  const extension = path.extname(last).toLowerCase();
  if (!KNOWN_EXTENSIONS.has(extension)) {
    segments[segments.length - 1] = `${last}.ts`;
  }
  return segments.join("/");
};

const safeRealpath = async (targetPath: string): Promise<string> => {
  try {
    return await realpath(targetPath);
  } catch {
    return path.resolve(targetPath);
  }
};

export interface TypeAwareGroupInput {
  readonly cases: readonly CapturedCase[];
  readonly eslintRuleId: string;
  readonly fixtureTsconfigBase?: string;
  readonly options: readonly unknown[];
  readonly plugins: Record<string, ESLint.Plugin>;
}

export interface TypeAwareGroupResult {
  readonly configErrorHashes: ReadonlySet<string>;
  readonly parseErrorHashes: ReadonlySet<string>;
  readonly reportedHashes: ReadonlySet<string>;
}

const prepareTypeAwareFiles = async (
  temporaryDirectory: string,
  input: TypeAwareGroupInput,
): Promise<{
  readonly filePaths: readonly string[];
  readonly fileToHash: ReadonlyMap<string, string>;
  readonly tsconfigPath: string;
}> => {
  const realTemporaryDirectory = await realpath(temporaryDirectory);
  const tsconfigPath = path.join(temporaryDirectory, "tsconfig.json");
  const baseCompilerOptions =
    input.fixtureTsconfigBase == null
      ? DEFAULT_COMPILER_OPTIONS
      : (tsconfigBaseSchema.parse(JSON.parse(input.fixtureTsconfigBase))
          .compilerOptions ?? DEFAULT_COMPILER_OPTIONS);

  await writeFile(
    tsconfigPath,
    JSON.stringify({
      compilerOptions: {
        ...baseCompilerOptions,
        allowJs: true,
        moduleDetection: "force",
      },
      include: TYPE_AWARE_PROJECT_INCLUDE,
    }),
    "utf-8",
  );

  const filePaths: string[] = [];
  const fileToHash = new Map<string, string>();
  await Promise.all(
    input.cases.map(async (testCase, index) => {
      const caseDirectoryName = `case-${String(index)}`;
      const relativePath = sanitizeRelativeTsPath(testCase);
      const fullPath = path.join(
        temporaryDirectory,
        caseDirectoryName,
        relativePath,
      );
      await mkdir(path.dirname(fullPath), { recursive: true });
      await writeFile(fullPath, testCase.code, "utf-8");
      filePaths.push(fullPath);
      fileToHash.set(
        path.join(realTemporaryDirectory, caseDirectoryName, relativePath),
        testCase.caseHash,
      );
    }),
  );

  return { filePaths, fileToHash, tsconfigPath };
};

const recordFileMessages = (
  result: ESLint.LintResult,
  hash: string,
  options: {
    readonly eslintRuleId: string;
    readonly parseErrorHashes: Set<string>;
    readonly reportedHashes: Set<string>;
  },
): void => {
  if (result.messages.some((message) => message.fatal === true)) {
    options.parseErrorHashes.add(hash);
  }
  if (
    result.messages.some((message) => message.ruleId === options.eslintRuleId)
  ) {
    options.reportedHashes.add(hash);
  }
};

const collectLintResults = async (
  results: readonly ESLint.LintResult[],
  fileToHash: ReadonlyMap<string, string>,
  eslintRuleId: string,
): Promise<{
  readonly parseErrorHashes: ReadonlySet<string>;
  readonly reportedHashes: ReadonlySet<string>;
}> => {
  const reportedHashes = new Set<string>();
  const parseErrorHashes = new Set<string>();
  const resolvedPaths = await Promise.all(
    results.map(async (result) => safeRealpath(result.filePath)),
  );
  for (const [index, result] of results.entries()) {
    const resolved = resolvedPaths[index];
    const hash = resolved == null ? undefined : fileToHash.get(resolved);
    if (hash != null) {
      recordFileMessages(result, hash, {
        eslintRuleId,
        parseErrorHashes,
        reportedHashes,
      });
    }
  }
  return { parseErrorHashes, reportedHashes };
};

export const runTypeAwareEslintGroup = async (
  input: TypeAwareGroupInput,
): Promise<TypeAwareGroupResult> => {
  const temporaryDirectory = await mkdtemp(
    path.join(os.tmpdir(), "eslint-parity-ta-"),
  );
  const ruleEntry: Linter.RuleEntry =
    input.options.length > 0 ? ["error", ...input.options] : "error";

  try {
    const { filePaths, fileToHash, tsconfigPath } = await prepareTypeAwareFiles(
      temporaryDirectory,
      input,
    );
    const eslint = new ESLint({
      cwd: temporaryDirectory,
      overrideConfig: [
        {
          files: ["**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"],
          languageOptions: {
            parser: tseslint.parser,
            parserOptions: {
              project: tsconfigPath,
              tsconfigRootDir: temporaryDirectory,
            },
          },
          linterOptions: {
            reportUnusedDisableDirectives: "off",
          },
          plugins: input.plugins,
          rules: {
            [input.eslintRuleId]: ruleEntry,
          },
        },
      ],
      overrideConfigFile: true,
    });

    const results = await eslint.lintFiles([...filePaths]);
    const collected = await collectLintResults(
      results,
      fileToHash,
      input.eslintRuleId,
    );
    return {
      configErrorHashes: new Set(),
      parseErrorHashes: collected.parseErrorHashes,
      reportedHashes: collected.reportedHashes,
    };
  } catch {
    return {
      configErrorHashes: new Set(input.cases.map((item) => item.caseHash)),
      parseErrorHashes: new Set(),
      reportedHashes: new Set(),
    };
  } finally {
    clearTsParserCaches();
    await rm(temporaryDirectory, { force: true, recursive: true });
  }
};
