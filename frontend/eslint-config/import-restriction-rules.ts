import type { Linter } from "eslint";
import { defineConfig } from "eslint/config";
import type { ESLintRules } from "eslint/rules";

import {
  serverFiles,
  sourceFiles,
  sourceTestFiles,
  testFiles,
} from "./constants.ts";

const routePaths = [
  {
    name: "@tanstack/solid-query",
    importNames: ["useQueryClient"],
    allowTypeImports: true,
    message:
      "useQueryClient bypasses route context in a route file. Read queryClient from loader context in a loader, or from Route.useRouteContext() in a component.",
  },
];

const restrictedNeverthrowImport = {
  regex: "^neverthrow(?:/|$)",
  caseSensitive: true,
  message:
    "neverthrow is not allowed outside non-test src/**/*.server.ts files and scripts. Use async/await in this file. Keep ResultAsync.fromPromise in a non-test server module for dependency failures.",
};

const scriptPatterns = [
  {
    regex: "^zod/.+$",
    message:
      'Import Zod from the `zod` package root. Use `import * as z from "zod"` for runtime code or `import type * as z from "zod"` for type-only code. Replace every `zod/*` source with `zod`. The package root is the only supported project entry point.',
  },
];

const serverPatterns = [
  ...scriptPatterns,
  {
    regex: String.raw`^\.{1,2}/`,
    message:
      "Relative source imports depend on the caller's directory. Replace ./ or ../ with the #/ alias and the path from src/.",
  },
];

const staticTypeAssertionMessage =
  "expectTypeOf tests a static type. Remove this assertion. Put the expected type on the production declaration with `: ExpectedType`, or constrain the value with `satisfies ExpectedType`. TypeScript checks this contract during the type check. Use Vitest `expect(...)` only for runtime behavior.";

const testPaths = [
  {
    name: "vitest",
    importNames: ["expectTypeOf"],
    allowTypeImports: true,
    message: staticTypeAssertionMessage,
  },
];

const globalPatterns = [...scriptPatterns, restrictedNeverthrowImport];
const sourcePatterns = [...serverPatterns, restrictedNeverthrowImport];
const e2ePatterns = [
  ...globalPatterns,
  {
    group: ["msw", "msw/**"],
    message:
      "MSW replaces real service responses in an end-to-end test. Remove the msw import and run the test against the real frontend and backend services.",
  },
];
const scriptTestIgnores = ["**/*.test.ts", "**/*.test.tsx"];

type RestrictedImportOptions = Extract<
  Extract<ESLintRules["no-restricted-imports"], unknown[]>[1],
  { paths?: unknown }
>;

const restrictedImports = (
  paths: NonNullable<RestrictedImportOptions["paths"]>,
  patterns: NonNullable<RestrictedImportOptions["patterns"]>,
) =>
  ({
    "no-restricted-imports": ["error", { paths, patterns }],
  }) satisfies Linter.RulesRecord;

export const importRestrictionRules = defineConfig(
  {
    rules: restrictedImports([], globalPatterns),
  },
  {
    files: sourceFiles,
    rules: restrictedImports([], sourcePatterns),
  },
  {
    files: serverFiles,
    rules: restrictedImports([], serverPatterns),
  },
  {
    files: ["src/routes/**/*.ts", "src/routes/**/*.tsx"],
    ignores: sourceTestFiles,
    rules: restrictedImports(routePaths, sourcePatterns),
  },
  {
    files: ["src/routes/**/*.server.ts"],
    rules: restrictedImports(routePaths, serverPatterns),
  },
  {
    files: ["scripts/**"],
    ignores: scriptTestIgnores,
    rules: restrictedImports([], scriptPatterns),
  },
  {
    // Clean scripts must run after node_modules has been removed.
    files: ["scripts/hard-clean.ts", "scripts/soft-clean.ts"],
    rules: restrictedImports(
      [],
      [
        ...globalPatterns,
        {
          group: ["**", "!node:*", "!node:*/**"],
          message:
            "This clean script must run without installed dependencies. Replace this import with a Node built-in whose source starts with node:.",
        },
      ],
    ),
  },
  {
    files: ["e2e/**"],
    rules: restrictedImports([], e2ePatterns),
  },
  {
    files: testFiles,
    rules: {
      ...restrictedImports(testPaths, globalPatterns),
      "no-restricted-globals": [
        "error",
        { name: "expectTypeOf", message: staticTypeAssertionMessage },
      ],
    },
  },
  {
    // Rule options replace the base test array. Keep both sets of restrictions.
    files: sourceTestFiles,
    rules: restrictedImports(testPaths, sourcePatterns),
  },
  {
    files: testFiles.map((glob) => ["e2e/**", glob]),
    rules: restrictedImports(testPaths, e2ePatterns),
  },
  {
    // The existing script exception includes test extensions other than .ts and .tsx.
    files: testFiles.map((glob) => ["scripts/**", glob]),
    ignores: scriptTestIgnores,
    rules: restrictedImports(testPaths, scriptPatterns),
  },
);
