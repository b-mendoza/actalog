import { realpath } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

import { ESLint } from "eslint";
import tseslint from "typescript-eslint";

import type { FixtureWorkspace } from "./fixture-workspace.ts";
import {
  buildErrorRuleEntry,
  createFixtureWorkspace,
} from "./fixture-workspace.ts";
import { sanitizeRelativeFixturePath } from "./replay-scope.ts";
import type { CapturedCase, NonEmptyCapturedCases } from "./types.ts";

const isClearCachesFunction = (value: unknown): value is () => void =>
  typeof value === "function";

const loadTsParserClearCaches = (): (() => void) | undefined => {
  try {
    const requireFromTsEslint = createRequire(
      import.meta.resolve("typescript-eslint"),
    );
    const loaded: unknown = requireFromTsEslint("@typescript-eslint/parser");
    return typeof loaded === "object" &&
      loaded != null &&
      "clearCaches" in loaded &&
      isClearCachesFunction(loaded.clearCaches)
      ? loaded.clearCaches
      : undefined;
  } catch {
    return undefined;
  }
};

const clearTsParserCaches = loadTsParserClearCaches();

const sanitizeRelativeTsPath = (testCase: CapturedCase): string =>
  sanitizeRelativeFixturePath(
    testCase.filename,
    testCase.jsx === true ? "case.tsx" : "case.ts",
    ".ts",
  );

const safeRealpath = async (targetPath: string): Promise<string> => {
  try {
    return await realpath(targetPath);
  } catch {
    return path.resolve(targetPath);
  }
};

interface TypeAwareGroupInput {
  readonly cases: NonEmptyCapturedCases;
  readonly eslintRuleId: string;
  readonly plugins: Record<string, ESLint.Plugin>;
}

export interface TypeAwareGroupResult {
  readonly configErrorHashes: ReadonlySet<string>;
  readonly parseErrorHashes: ReadonlySet<string>;
  readonly reportedHashes: ReadonlySet<string>;
}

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
  workspace: FixtureWorkspace,
  eslintRuleId: string,
) => {
  const reportedHashes = new Set<string>();
  const parseErrorHashes = new Set<string>();
  const resolvedPaths = await Promise.all(
    results.map(async (result) => safeRealpath(result.filePath)),
  );
  for (const [index, result] of results.entries()) {
    const resolved = resolvedPaths[index];
    const row = resolved == null ? undefined : workspace.resolveRow(resolved);
    if (row != null) {
      recordFileMessages(result, row.testCase.caseHash, {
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
  const [firstCase] = input.cases;
  let workspace: FixtureWorkspace | null = null;

  try {
    workspace = await createFixtureWorkspace({
      cases: input.cases,
      prefix: "eslint-parity-ta-",
      resolveRelativePath: sanitizeRelativeTsPath,
      typeAware: true,
    });
    const eslint = new ESLint({
      cwd: workspace.directory,
      overrideConfig: [
        {
          files: ["**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"],
          languageOptions: {
            parser: tseslint.parser,
            parserOptions: {
              project: workspace.tsconfigPath,
              tsconfigRootDir: workspace.directory,
            },
          },
          linterOptions: {
            reportUnusedDisableDirectives: "off",
          },
          plugins: input.plugins,
          rules: {
            [input.eslintRuleId]: buildErrorRuleEntry(firstCase.options),
          },
        },
      ],
      overrideConfigFile: true,
    });

    const results = await eslint.lintFiles(
      workspace.rows.map((row) => row.fullPath),
    );
    const collected = await collectLintResults(
      results,
      workspace,
      input.eslintRuleId,
    );
    return { ...collected, configErrorHashes: new Set() };
  } catch {
    return {
      configErrorHashes: new Set(input.cases.map((item) => item.caseHash)),
      parseErrorHashes: new Set(),
      reportedHashes: new Set(),
    };
  } finally {
    clearTsParserCaches?.();
    await workspace?.cleanup();
  }
};
