import { defineConfig } from "eslint/config";
import globals from "globals";

import { serverFiles, sourceFiles, testFiles } from "./constants.ts";
import { sourceRestrictedSyntax } from "./global-rules.ts";

const sourceTypeScriptFiles = ["src/**/*.{ts,tsx,mts,cts}"];
const effectProgramFiles = [
  ...serverFiles,
  "src/**/*.server.test.ts",
  "scripts/**/*.{ts,tsx,mts,cts}",
];
const requestRuntimeFiles = [
  "src/shared/libs/effect/request-runtime.mod.server.ts",
];

export const sourceRules = defineConfig(
  {
    files: ["src/**"],
    rules: {
      "no-restricted-syntax": ["error", ...sourceRestrictedSyntax],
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
      "actalog/no-server-module-state": "error",
    },
  },
  {
    files: sourceTypeScriptFiles,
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
      "actalog/require-module-file-name": "error",
    },
  },
  {
    files: ["src/start.ts"],
    rules: {
      "actalog/require-start-csrf-middleware": "error",
    },
  },
  {
    files: ["src/**/*.server.{ts,tsx}", "src/routes/api/**/*.{ts,tsx}"],
    rules: {
      "actalog/require-fetch-body-handling": "error",
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/**/*.test.{ts,tsx}"],
    rules: {
      "actalog/no-module-scope-time": "error",
    },
  },
  {
    files: sourceTypeScriptFiles,
    ignores: testFiles,
    rules: {
      "actalog/no-function-scope-static-literal": "error",
    },
  },
  {
    files: effectProgramFiles,
    rules: {
      "actalog/no-discarded-effect-program": "error",
    },
  },
  {
    files: serverFiles,
    rules: {
      "actalog/no-swallowed-effect-failure": "error",
    },
  },
  {
    files: serverFiles,
    ignores: requestRuntimeFiles,
    rules: {
      "actalog/no-effect-runtime-escape": "error",
    },
  },
  // Source files can mix browser and Node code. shared-node-browser omits window and process.
  // Oxlint needs explicit globs because it does not support extglobs.
  {
    files: sourceFiles,
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    rules: {
      "@eslint-react/globals": "error",
      "@eslint-react/immutability": "error",
      "@eslint-react/refs": "error",
      "react-hooks/capitalized-calls": "error",
      "@eslint-react/no-missing-context-display-name": "error",
    },
  },
  {
    files: serverFiles,
    rules: {
      "actalog/no-server-try-catch": "error",
      // actalog/no-server-try-catch rejects every catch clause in these files.
      // The repairs of these two rules keep the catch clause, so they cannot pass.
      "preserve-caught-error": "off",
      "unicorn/prefer-optional-catch-binding": "off",
    },
  },
);
