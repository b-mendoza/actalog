import type { Linter } from "eslint";
import { defineConfig } from "eslint/config";
import type { ESLintRules } from "eslint/rules";

import {
  serverFiles,
  sourceFiles,
  sourceTestFiles,
  testFiles,
} from "./constants.ts";

// Each query API needs its own repair message, including source re-exports.
const queryPaths = [
  {
    name: "@tanstack/react-query",
    importNames: ["useQuery"],
    allowTypeImports: true,
    message:
      "Runtime useQuery does not suspend for pending data. Use named useSuspenseQuery imports with an ancestor Suspense boundary and suitable error handling. Replace namespace imports and wildcard exports with explicit allowed APIs.",
  },
  {
    name: "@tanstack/react-query",
    importNames: ["useQueries"],
    allowTypeImports: true,
    message:
      "Runtime useQueries does not suspend for pending data. Replace it with named useSuspenseQueries imports, an ancestor Suspense boundary, and suitable error handling. Replace namespace imports and wildcard exports with explicit allowed APIs.",
  },
  {
    name: "@tanstack/react-query",
    importNames: ["useInfiniteQuery"],
    allowTypeImports: true,
    message:
      "Runtime useInfiniteQuery does not suspend for pending data. Replace it with named useSuspenseInfiniteQuery imports, an ancestor Suspense boundary, and suitable error handling. Replace namespace imports and wildcard exports with explicit allowed APIs.",
  },
];

// Route data must use the route context rather than separate client contexts.
const routePaths = [
  ...queryPaths,
  {
    name: "#/shared/libs/trpc/client/client-runtime.mod",
    importNames: ["trpcContext"],
    allowTypeImports: true,
    message:
      "trpcContext bypasses route context in a route file. Read trpc from loader context in a loader, or from Route.useRouteContext() in a component. Keep TRPCProvider setup outside route files.",
  },
  {
    name: "@tanstack/react-query",
    importNames: ["useQueryClient"],
    allowTypeImports: true,
    message:
      "useQueryClient bypasses route context in a route file. Read queryClient from loader context in a loader, or from Route.useRouteContext() in a component.",
  },
];

// Result wrappers belong only at server dependency boundaries and in scripts.
const restrictedNeverthrowImport = {
  regex: "^neverthrow(?:/|$)",
  caseSensitive: true,
  message:
    "neverthrow is not allowed outside non-test src/**/*.server.ts files and scripts. Use async/await in this file. Keep ResultAsync.fromPromise in a non-test server module for dependency failures.",
};

// The zod package root is the only supported entry point.
const scriptPatterns = [
  {
    regex: "^zod/.+$",
    message:
      'Import Zod from the `zod` package root. Use `import * as z from "zod"` for runtime code or `import type * as z from "zod"` for type-only code. Replace every `zod/*` source with `zod`. The package root is the only supported project entry point.',
  },
];

// The alias keeps source imports independent of the caller's directory.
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
  ...queryPaths,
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
    rules: restrictedImports(queryPaths, globalPatterns),
  },
  {
    // Source imports keep the global bans and use the stable #/ alias.
    files: sourceFiles,
    rules: restrictedImports(queryPaths, sourcePatterns),
  },
  {
    // Server boundaries use ResultAsync and the source alias.
    files: serverFiles,
    rules: restrictedImports(queryPaths, serverPatterns),
  },
  {
    // Route tests do not read route data. Route components use their context.
    files: ["src/routes/**/*.ts", "src/routes/**/*.tsx"],
    ignores: sourceTestFiles,
    rules: restrictedImports(routePaths, sourcePatterns),
  },
  {
    // Route server boundaries use ResultAsync and keep route context bans.
    files: ["src/routes/**/*.server.ts"],
    rules: restrictedImports(routePaths, serverPatterns),
  },
  {
    // Scripts can use ResultAsync without adding it to browser or test code.
    files: ["scripts/**"],
    ignores: scriptTestIgnores,
    rules: restrictedImports(queryPaths, scriptPatterns),
  },
  {
    // Clean scripts must run after node_modules has been removed.
    files: ["scripts/hard-clean.ts", "scripts/soft-clean.ts"],
    rules: restrictedImports(queryPaths, [
      ...globalPatterns,
      {
        group: ["**", "!node:*", "!node:*/**"],
        message:
          "This clean script must run without installed dependencies. Replace this import with a Node built-in whose source starts with node:.",
      },
    ]),
  },
  {
    // End-to-end tests exercise the running services, not mocked responses.
    files: ["e2e/**"],
    rules: restrictedImports(queryPaths, e2ePatterns),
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
