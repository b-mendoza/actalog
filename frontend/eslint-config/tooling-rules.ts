import { defineConfig } from "eslint/config";
import globals from "globals";

import { PLUGIN_NAMES, SEVERITY_LEVELS } from "./constants.ts";

export const toolingRules = defineConfig(
  {
    files: ["**/*.{js,jsx,ts,tsx,mjs,cjs,mts,cts}"],
    ignores: ["src/**"],
    rules: {
      [`${PLUGIN_NAMES.Actalog}/no-cwd-relative-recursive-rm`]:
        SEVERITY_LEVELS.Error,
    },
  },
  {
    files: [
      "e2e/**/*.ts",
      "playwright.config.ts",
      "eslint.config.ts",
      "eslint-config/**/*.ts",
      "scripts/**/*.ts",
      "vite.config.ts",
      "vitest.config.ts",
      "oxlint-plugin-actalog/**/*.ts",
    ],
    languageOptions: {
      globals: globals.node,
    },
  },
  {
    files: ["eslint.config.ts"],
    rules: {
      // ESLint builds global ignore metadata before exporting its configuration.
      [`${PLUGIN_NAMES.Unicorn}/no-top-level-side-effects`]: [
        SEVERITY_LEVELS.Error,
        { allow: { "eslint/config": ["globalIgnores"] } },
      ],
    },
  },
  {
    files: ["oxlint-plugin-actalog/index.ts"],
    rules: {
      // definePlugin returns the plugin unchanged and provides its type contract.
      [`${PLUGIN_NAMES.Unicorn}/no-top-level-side-effects`]: [
        SEVERITY_LEVELS.Error,
        { allow: { "@oxlint/plugins": ["definePlugin"] } },
      ],
    },
  },
  {
    files: ["oxlint-plugin-actalog/rules/*.ts"],
    rules: {
      [`${PLUGIN_NAMES.Actalog}/require-rule-contract`]: SEVERITY_LEVELS.Error,
      // defineRule returns each rule unchanged and types its visitor callbacks.
      [`${PLUGIN_NAMES.Unicorn}/no-top-level-side-effects`]: [
        SEVERITY_LEVELS.Error,
        { allow: { "@oxlint/plugins": ["defineRule"] } },
      ],
    },
  },
  {
    files: ["e2e/**"],
    rules: {
      [`${PLUGIN_NAMES.Actalog}/no-e2e-network-mock`]: SEVERITY_LEVELS.Error,
      [`${PLUGIN_NAMES.Actalog}/no-playwright-elapsed-wait`]:
        SEVERITY_LEVELS.Error,
    },
  },
  {
    files: ["playwright.config.ts"],
    rules: {
      [`${PLUGIN_NAMES.Actalog}/no-playwright-web-server`]:
        SEVERITY_LEVELS.Error,
    },
  },
);
