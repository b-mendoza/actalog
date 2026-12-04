import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

import type { CapturedCase, PluginAdapterId } from "./types.ts";

const STRING_COLLATOR = new Intl.Collator("en");

interface PluginAdapterSpec {
  readonly id: PluginAdapterId;
  readonly findTestFiles: (sourceRoot: string, shortName: string) => string[];
  readonly getFixturesRootDir?: (sourceRoot: string) => string;
  readonly shouldSkipCase?: (
    testCase: CapturedCase,
    sourceRoot: string,
  ) => string | null;
}

const existingSingleFile = (candidate: string): string[] =>
  existsSync(candidate) ? [candidate] : [];

const findTypescriptEslintTestFiles = (
  sourceRoot: string,
  shortName: string,
): string[] => {
  const rulesRoot = path.join(sourceRoot, "packages/eslint-plugin/tests/rules");
  const single = path.join(rulesRoot, `${shortName}.test.ts`);
  if (existsSync(single)) {
    return [single];
  }
  const nestedDirectory = path.join(rulesRoot, shortName);
  return existsSync(nestedDirectory)
    ? readdirSync(nestedDirectory)
        .filter((entry) => entry.endsWith(".test.ts"))
        .toSorted((left, right) => STRING_COLLATOR.compare(left, right))
        .map((entry) => path.join(nestedDirectory, entry))
    : [];
};

const REACT_HOOKS_TEST_FILES: Readonly<Record<string, string>> = {
  "exhaustive-deps":
    "packages/eslint-plugin-react-hooks/__tests__/ESLintRuleExhaustiveDeps-test.js",
  immutability:
    "packages/eslint-plugin-react-hooks/__tests__/ReactCompilerRuleTypescript-test.ts",
  "rules-of-hooks":
    "packages/eslint-plugin-react-hooks/__tests__/ESLintRulesOfHooks-test.js",
};

const getImportXFixtureSkipReason = (
  testCase: CapturedCase,
  sourceRoot: string,
): string | null => {
  // Duplicate import cases depend on resolvers that Oxlint cannot use.
  const settings = testCase.settings ?? {};
  if (
    testCase.rule === "import/no-duplicates" &&
    (settings["import-x/resolver"] != null ||
      settings["import-x/resolver-next"] != null)
  ) {
    return "case configures an upstream import-x resolver";
  }
  const fixturesRoot = path.join(sourceRoot, "test/fixtures");
  if (testCase.filename != null) {
    const normalized = testCase.filename.replaceAll("\\", "/");
    if (
      normalized.includes("test/fixtures") ||
      normalized.startsWith(fixturesRoot.replaceAll("\\", "/"))
    ) {
      return "filename points into upstream import-x test fixtures";
    }
  }
  return null;
};

// Adapter order matches the approved design.
export const PLUGIN_ADAPTERS: readonly PluginAdapterSpec[] = [
  {
    findTestFiles: (sourceRoot, shortName) =>
      existingSingleFile(
        path.join(sourceRoot, `tests/lib/rules/${shortName}.js`),
      ),
    id: "eslint",
  },
  {
    findTestFiles: (sourceRoot, shortName) =>
      existingSingleFile(path.join(sourceRoot, `__tests__/${shortName}.js`)),
    id: "promise",
  },
  {
    findTestFiles: (sourceRoot, shortName) =>
      existingSingleFile(
        path.join(sourceRoot, `tests/lib/rules/${shortName}.js`),
      ),
    id: "n",
  },
  {
    findTestFiles: (sourceRoot, shortName) =>
      existingSingleFile(path.join(sourceRoot, `tests/${shortName}.test.ts`)),
    id: "vitest",
  },
  {
    findTestFiles: (sourceRoot, shortName) =>
      existingSingleFile(
        path.join(sourceRoot, `__tests__/src/rules/${shortName}.spec.js`),
      ),
    id: "jsx-a11y-x",
  },
  {
    findTestFiles: (sourceRoot, shortName) =>
      existingSingleFile(path.join(sourceRoot, `test/${shortName}.js`)),
    id: "unicorn",
  },
  {
    findTestFiles: findTypescriptEslintTestFiles,
    getFixturesRootDir: (sourceRoot) =>
      path.join(sourceRoot, "packages/eslint-plugin/tests/fixtures"),
    id: "typescript-eslint",
  },
  {
    findTestFiles: (sourceRoot, shortName) =>
      existingSingleFile(
        path.join(sourceRoot, `test/rules/${shortName}.spec.ts`),
      ),
    getFixturesRootDir: (sourceRoot) => path.join(sourceRoot, "test/fixtures"),
    id: "import-x",
    shouldSkipCase: getImportXFixtureSkipReason,
  },
  {
    findTestFiles: (sourceRoot, shortName) => {
      const relativePath = REACT_HOOKS_TEST_FILES[shortName];
      return relativePath == null
        ? []
        : existingSingleFile(path.join(sourceRoot, relativePath));
    },
    id: "react-hooks",
  },
];

export const getAdapterById = (
  id: PluginAdapterId,
): PluginAdapterSpec | undefined =>
  PLUGIN_ADAPTERS.find((adapter) => adapter.id === id);
