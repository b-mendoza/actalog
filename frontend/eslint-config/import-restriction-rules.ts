import type { Linter } from "eslint";
import { defineConfig } from "eslint/config";
import type { ESLintRules } from "eslint/rules";

import { serverFiles, sourceTestFiles, testFiles } from "./constants.ts";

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

const effectNamespaceMessage =
  'Effect modules require namespace imports from their subpaths. Replace this import with `import * as Schema from "effect/Schema"` for schemas or `import * as Effect from "effect/Effect"` for programs. Do not import the package root or re-export its modules.';
const browserEffectMessage =
  "Only effect/Schema is available to application browser code. Move the Effect program, HTTP client or telemetry into a .mod.server.ts file and call it through a server function.";
const transportEffectMessage =
  "This import bypasses the shared HTTP deadlines, retry policy and cleanup. Use getHealth(schema) or postEarlyAccess(row) from #/shared/libs/http/http-client.mod.server.";
const telemetryEffectMessage =
  "Direct telemetry can expose private data. Use runtime.run for the operation and the request DiagnosticsService for attempt details.";
const appZodMessage =
  'Application validation must use the shared Effect Schema contract. Replace Zod with `import * as Schema from "effect/Schema"` and derive the value type from schema.Type.';
const toolingZodMessage =
  'Tooling uses the Zod package root. Replace this subpath with `import * as z from "zod"`.';
const managedRuntimeMessage =
  "effect/ManagedRuntime creates a long-lived runtime outside request scope and bypasses request cancellation, correlation and safe diagnostics. Return the program or yield* it inside Effect.gen; at a server boundary use runtime.run(operation, program).";
const effectScopeExclusionMessage =
  "Effect packages are only allowed in src/ (effect/Schema in browser code, Effect subpaths in .server.ts and .server.test.ts) and dependency-using scripts.";
const effectScopedPackageMessage =
  "@effect/* packages are excluded until explicitly approved. Use the approved effect/* namespace subpaths instead.";

const effectCommonPatterns = [
  {
    regex: "^effect$",
    caseSensitive: true,
    message: effectNamespaceMessage,
  },
  {
    regex: "^effect/(?:http|observability)$",
    caseSensitive: true,
    message: effectNamespaceMessage,
  },
  {
    regex: "^@effect(?:/|$)",
    caseSensitive: true,
    message: effectScopedPackageMessage,
  },
];

const toolingZodPattern = {
  regex: "^zod/.+$",
  caseSensitive: true,
  message: toolingZodMessage,
};

const appZodPattern = {
  regex: "^zod(?:/|$)",
  caseSensitive: true,
  message: appZodMessage,
};

const relativeImportPattern = {
  regex: String.raw`^\.{1,2}/`,
  message:
    "Relative source imports depend on the caller's directory. Replace ./ or ../ with the #/ alias and the path from src/.",
};

const browserEffectPattern = {
  regex: "^effect/(?!(?:Schema|http|observability)$).+$",
  caseSensitive: true,
  message: browserEffectMessage,
};

const globalEffectPattern = {
  regex: "^effect/(?!(?:http|observability)$).+$",
  caseSensitive: true,
  message: effectScopeExclusionMessage,
};

const transportEffectPattern = {
  regex: "^effect/http/.+$",
  caseSensitive: true,
  message: transportEffectMessage,
};

const telemetryEffectPattern = {
  regex: "^effect/observability/.+$",
  caseSensitive: true,
  message: telemetryEffectMessage,
};

const managedRuntimePattern = {
  regex: "^effect/ManagedRuntime(?:/|$)",
  caseSensitive: true,
  message: managedRuntimeMessage,
};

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

const globalPatterns = [
  toolingZodPattern,
  ...effectCommonPatterns,
  globalEffectPattern,
];
const scriptPatterns = [
  toolingZodPattern,
  ...effectCommonPatterns,
  telemetryEffectPattern,
];
const serverTestPatterns = [
  appZodPattern,
  relativeImportPattern,
  ...effectCommonPatterns,
];
const telemetryServerPatterns = [...serverTestPatterns, managedRuntimePattern];
const httpAllowedServerPatterns = [
  ...telemetryServerPatterns,
  telemetryEffectPattern,
];
const serverPatterns = [...httpAllowedServerPatterns, transportEffectPattern];
const browserSourcePatterns = [
  appZodPattern,
  relativeImportPattern,
  ...effectCommonPatterns,
  browserEffectPattern,
];
const e2ePatterns = [
  ...globalPatterns,
  {
    group: ["msw", "msw/**"],
    message:
      "MSW replaces real service responses in an end-to-end test. Remove the msw import and run the test against the real frontend and backend services.",
  },
];
const scriptTestIgnores = ["**/*.test.ts", "**/*.test.tsx"];
const allSourceFiles = ["src/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"];
const httpAdapterServerFiles = [
  "src/shared/libs/http/http-client.mod.server.ts",
  "src/shared/libs/effect/request-runtime.mod.server.ts",
];
const telemetryServerFiles = ["src/shared/libs/effect/telemetry.mod.server.ts"];
const serverTestFiles = ["src/**/*.server.test.ts"];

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
    files: allSourceFiles,
    rules: restrictedImports(queryPaths, browserSourcePatterns),
  },
  {
    files: serverFiles,
    rules: restrictedImports(queryPaths, serverPatterns),
  },
  {
    files: httpAdapterServerFiles,
    rules: restrictedImports(queryPaths, httpAllowedServerPatterns),
  },
  {
    files: telemetryServerFiles,
    rules: restrictedImports(queryPaths, telemetryServerPatterns),
  },
  {
    files: ["src/routes/**/*.ts", "src/routes/**/*.tsx"],
    ignores: sourceTestFiles,
    rules: restrictedImports(routePaths, browserSourcePatterns),
  },
  {
    files: ["src/routes/**/*.server.ts"],
    rules: restrictedImports(routePaths, serverPatterns),
  },
  {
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
    files: testFiles.map((glob) => ["src/**", glob]),
    rules: restrictedImports(testPaths, browserSourcePatterns),
  },
  {
    files: serverTestFiles,
    rules: restrictedImports(testPaths, serverTestPatterns),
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
