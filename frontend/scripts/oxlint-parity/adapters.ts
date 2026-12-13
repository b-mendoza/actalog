import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

import type { CapturedCase, PluginAdapterId } from "./types.ts";

const STRING_COLLATOR = new Intl.Collator("en");

interface PluginAdapterSpec {
  readonly findTestFiles: (sourceRoot: string, shortName: string) => string[];
  readonly fixturesSubpath?: string;
  readonly id: PluginAdapterId;
  readonly shouldSkipCase?: (
    testCase: CapturedCase,
    sourceRoot: string,
  ) => string | null;
}

const existingSingleFile = (candidate: string): string[] =>
  existsSync(candidate) ? [candidate] : [];

const singleFileAdapter = (
  id: PluginAdapterId,
  pathParts: readonly [prefix: string, suffix: string],
  extra: Pick<PluginAdapterSpec, "fixturesSubpath" | "shouldSkipCase"> = {},
): PluginAdapterSpec => ({
  ...extra,
  findTestFiles: (sourceRoot, shortName) =>
    existingSingleFile(
      path.join(sourceRoot, `${pathParts[0]}${shortName}${pathParts[1]}`),
    ),
  id,
});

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

export const shouldSkipImportCase = (testCase: CapturedCase): boolean => {
  // Duplicate import cases depend on resolvers that Oxlint cannot use.
  const settings = testCase.settings ?? {};
  return (
    (testCase.rule === "import/no-duplicates" &&
      (settings["import-x/resolver"] != null ||
        settings["import-x/resolver-next"] != null)) ||
    testCase.filename?.replaceAll("\\", "/").includes("test/fixtures") === true
  );
};

const getImportXFixtureSkipReason = (testCase: CapturedCase): string | null => {
  // Duplicate import cases depend on resolvers that Oxlint cannot use.
  const settings = testCase.settings ?? {};
  if (
    testCase.rule === "import/no-duplicates" &&
    (settings["import-x/resolver"] != null ||
      settings["import-x/resolver-next"] != null)
  ) {
    return "case configures an upstream import-x resolver";
  }
  if (
    testCase.filename?.replaceAll("\\", "/").includes("test/fixtures") === true
  ) {
    return "filename points into upstream import-x test fixtures";
  }
  return null;
};

// Adapter order matches the approved design.
export const PLUGIN_ADAPTERS: readonly PluginAdapterSpec[] = [
  singleFileAdapter("eslint", ["tests/lib/rules/", ".js"]),
  singleFileAdapter("promise", ["__tests__/", ".js"]),
  singleFileAdapter("n", ["tests/lib/rules/", ".js"]),
  singleFileAdapter("vitest", ["tests/", ".test.ts"]),
  singleFileAdapter("jsx-a11y-x", ["__tests__/src/rules/", ".spec.js"]),
  singleFileAdapter("unicorn", ["test/", ".js"]),
  {
    findTestFiles: findTypescriptEslintTestFiles,
    fixturesSubpath: "packages/eslint-plugin/tests/fixtures",
    id: "typescript-eslint",
  },
  singleFileAdapter("import-x", ["test/rules/", ".spec.ts"], {
    fixturesSubpath: "test/fixtures",
    shouldSkipCase: getImportXFixtureSkipReason,
  }),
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
