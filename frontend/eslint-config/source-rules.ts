import neverthrow from "@ninoseki/eslint-plugin-neverthrow";
import { defineConfig } from "eslint/config";
import globals from "globals";

import { PLUGIN_NAMES, SEVERITY_LEVELS } from "./constants.ts";

// The plugin message steers fixes to match() or _unsafeUnwrap(). Replace it
// with the isErr() guard from docs/conventions.md. The rule logic is unchanged.
const pluginMustUseResult = neverthrow.rules?.["must-use-result"];
if (pluginMustUseResult == null) {
  throw new Error(
    "@ninoseki/eslint-plugin-neverthrow must provide must-use-result for the neverthrow policy.",
  );
}
const mustUseResult = {
  ...pluginMustUseResult,
  meta: {
    ...pluginMustUseResult.meta,
    messages: {
      mustUseResult:
        "This code does not handle a neverthrow result, so its failure can disappear. Assign the result and check `isErr()`. Throw or return the error at the boundary: `const result = await operation(); if (result.isErr()) { throw result.error; } return result.value;`. You can also return the result to a caller that checks it. Do not use `match()`, `_unsafeUnwrap()`, or `_unsafeUnwrapErr()` for this repair.",
    },
  },
};

export const sourceRules = defineConfig(
  {
    files: ["src/start.ts"],
    rules: {
      [`${PLUGIN_NAMES.Actalog}/require-start-csrf-middleware`]:
        SEVERITY_LEVELS.Error,
    },
  },
  {
    files: ["src/**/*.server.{ts,tsx}", "src/routes/api/**/*.{ts,tsx}"],
    rules: {
      [`${PLUGIN_NAMES.Actalog}/require-fetch-body-handling`]:
        SEVERITY_LEVELS.Error,
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/**/*.test.{ts,tsx}"],
    rules: {
      [`${PLUGIN_NAMES.Actalog}/no-module-scope-time`]: SEVERITY_LEVELS.Error,
    },
  },
  {
    rules: {
      // Trimming changes accepted values, including secrets.
      [`${PLUGIN_NAMES.Zod}/prefer-string-schema-with-trim`]:
        SEVERITY_LEVELS.Off,
      // Dynamic values are valid without zod-compiler, which is not installed.
      [`${PLUGIN_NAMES.Zod}/no-dynamic-schema-value`]: SEVERITY_LEVELS.Off,
    },
  },
  {
    files: ["**/*.{ts,tsx,mts,cts}"],
    plugins: {
      [PLUGIN_NAMES.Neverthrow]: {
        ...neverthrow,
        rules: { "must-use-result": mustUseResult },
      },
    },
    rules: {
      [`${PLUGIN_NAMES.Neverthrow}/must-use-result`]: SEVERITY_LEVELS.Error,
    },
  },
  // Source files can mix browser and Node code. shared-node-browser omits window and process.
  // Oxlint needs explicit globs because it does not support extglobs.
  {
    files: ["src/**/*.ts", "src/**/*.tsx"],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    rules: {
      // Render purity prevents shared state changes and premature ref access.
      [`${PLUGIN_NAMES.ESLintReact}/globals`]: SEVERITY_LEVELS.Error,
      [`${PLUGIN_NAMES.ESLintReact}/immutability`]: SEVERITY_LEVELS.Error,
      [`${PLUGIN_NAMES.ESLintReact}/refs`]: SEVERITY_LEVELS.Error,
      [`${PLUGIN_NAMES.ReactHooks}/capitalized-calls`]: SEVERITY_LEVELS.Error,
      // Context names make component diagnostics useful.
      [`${PLUGIN_NAMES.ESLintReact}/no-missing-context-display-name`]:
        SEVERITY_LEVELS.Error,
      // Schema checks must allow valid data without hidden key changes.
      [`${PLUGIN_NAMES.Zod}/no-conflicting-checks`]: SEVERITY_LEVELS.Error,
      [`${PLUGIN_NAMES.Zod}/no-transform-in-record-key`]: SEVERITY_LEVELS.Error,
      [`${PLUGIN_NAMES.Zod}/no-unnecessary-readonly`]: SEVERITY_LEVELS.Error,
      [`${PLUGIN_NAMES.Zod}/prefer-validate`]: SEVERITY_LEVELS.Error,
    },
  },
  {
    files: ["src/**/*.server.ts"],
    rules: {
      [`${PLUGIN_NAMES.Actalog}/no-server-try-catch`]: SEVERITY_LEVELS.Error,
    },
  },
  {
    files: [
      "src/**/*.mod.server.{ts,tsx}",
      "src/shared/database/**/*.server.{ts,tsx}",
      "src/routes/api/**/*.{ts,tsx}",
      "src/shared/middlewares/**/*.{ts,tsx}",
    ],
    rules: {
      [`${PLUGIN_NAMES.Actalog}/no-server-module-state`]: SEVERITY_LEVELS.Error,
    },
  },
  {
    files: ["src/**/*.{ts,tsx,mts,cts}"],
    ignores: [
      "src/routes/**",
      "src/router.tsx",
      "src/start.ts",
      "src/routeTree.gen.ts",
      "src/tests/setup-test-environment.ts",
      "src/**/*.mod.ts",
      "src/**/*.mod.tsx",
      "src/**/*.mod.server.ts",
      "src/**/*.mod.test.ts",
      "src/**/*.mod.test.tsx",
      "src/**/*.mod.server.test.ts",
    ],
    rules: {
      [`${PLUGIN_NAMES.Actalog}/require-module-file-name`]:
        SEVERITY_LEVELS.Error,
    },
  },
  {
    files: ["src/**/*.mod.tsx"],
    ignores: ["src/routes/**"],
    rules: {
      [`${PLUGIN_NAMES.Actalog}/require-module-jsx`]: SEVERITY_LEVELS.Error,
    },
  },
);
