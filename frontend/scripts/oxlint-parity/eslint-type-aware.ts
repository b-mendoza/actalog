import { realpath } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

import type { Linter } from "eslint";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";

import type { FixtureWorkspace } from "./fixture-workspace.ts";
import {
  buildErrorRuleEntry,
  createFixtureWorkspace,
} from "./fixture-workspace.ts";
import { sanitizeRelativeFixturePath } from "./replay-scope.ts";
import type {
  CapturedCase,
  EslintCaseVerdict,
  NonEmptyCapturedCases,
  OxlintCaseVerdict,
} from "./types.ts";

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

export const classifyEslintMessages = (
  messages: readonly Linter.LintMessage[],
  eslintRuleId: string,
): OxlintCaseVerdict => {
  if (messages.some((message) => message.fatal === true)) {
    return "parse-error";
  }
  return messages.some((message) => message.ruleId === eslintRuleId)
    ? "report"
    : "clean";
};

interface TypeAwareGroupInput {
  readonly cases: NonEmptyCapturedCases;
  readonly eslintRuleId: string;
  readonly plugins: Record<string, ESLint.Plugin>;
}

const collectTypeAwareVerdicts = async (
  results: readonly ESLint.LintResult[],
  workspace: FixtureWorkspace,
  eslintRuleId: string,
): Promise<readonly EslintCaseVerdict[]> => {
  const verdicts: EslintCaseVerdict[] = Array.from(
    { length: workspace.rows.length },
    () => "clean",
  );
  const resolvedPaths = await Promise.all(
    results.map(async (result) => safeRealpath(result.filePath)),
  );
  for (const [index, result] of results.entries()) {
    const resolved = resolvedPaths[index];
    const row = resolved == null ? undefined : workspace.resolveRow(resolved);
    if (row != null) {
      verdicts[row.index] = classifyEslintMessages(
        result.messages,
        eslintRuleId,
      );
    }
  }
  return verdicts;
};

export const runTypeAwareEslintGroup = async (
  input: TypeAwareGroupInput,
): Promise<readonly EslintCaseVerdict[]> => {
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
    return await collectTypeAwareVerdicts(
      results,
      workspace,
      input.eslintRuleId,
    );
  } catch {
    return input.cases.map(() => "config-error");
  } finally {
    clearTsParserCaches?.();
    await workspace?.cleanup();
  }
};
