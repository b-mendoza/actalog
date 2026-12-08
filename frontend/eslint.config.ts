/**
 * Oxlint owns native rules, including ESLint rules registered under aliases.
 * ESLint owns JS-plugin rules and the exceptions in eslint-config/eslint-only-rules.json.
 */
import path from "node:path";

import { defineConfig } from "eslint/config";
import oxlint from "eslint-plugin-oxlint";

import { addOxlintAliasDisables } from "./eslint-config/oxlint-aliases.ts";
import { policyConfigs } from "./eslint-config/policy.ts";

const oxlintConfigs = defineConfig(
  // @ts-expect-error TS2345: eslint-plugin-oxlint returns configs with @types/eslint 9 LanguageOptions without a string index signature.
  oxlint
    .buildFromOxlintConfigFile(
      path.join(import.meta.dirname, ".oxlintrc.json"),
      {
        typeAware: true,
      },
    )
    // Rule-less copies must not set ESLint ignores or add empty overrides.
    .filter((config) => Object.keys(config.rules ?? {}).length > 0)
    .map((config) => ({
      ...config,
      rules: addOxlintAliasDisables(config.rules ?? {}),
    })),
);

export default defineConfig(...policyConfigs, ...oxlintConfigs);
