/**
 * This configuration is the source of the lint policy. Regenerate .oxlintrc.json
 * after each rule or ignore change. Do not edit the generated file.
 * Core no-restricted-syntax holds global bans. Scoped syntax policies use
 * separate Actalog rule IDs so a waiver affects only one policy.
 */
import path from "node:path";

import e18e from "@e18e/eslint-plugin";
import eslint from "@eslint/js";
import eslintReact from "@eslint-react/eslint-plugin";
import pluginQuery from "@tanstack/eslint-plugin-query";
import pluginRouter from "@tanstack/eslint-plugin-router";
import pluginStart from "@tanstack/eslint-plugin-start";
import { defineConfig, globalIgnores } from "eslint/config";
import love from "eslint-config-love";
import betterTailwindcss from "eslint-plugin-better-tailwindcss";
import jsxA11yX from "eslint-plugin-jsx-a11y-x";
import noUnsanitized from "eslint-plugin-no-unsanitized";
import reactHooks from "eslint-plugin-react-hooks";
import reactYouMightNotNeedAnEffect from "eslint-plugin-react-you-might-not-need-an-effect";
import regexp from "eslint-plugin-regexp";
import simpleImportSort from "eslint-plugin-simple-import-sort";
import { configs as sonarjsConfigs } from "eslint-plugin-sonarjs";
import unicorn from "eslint-plugin-unicorn";
import eslintPluginZod from "eslint-plugin-zod";
import tseslint from "typescript-eslint";

import actalog from "../eslint-plugin-actalog/index.ts";
import { PLUGIN_NAMES, SEVERITY_LEVELS } from "./constants.ts";
import { directiveCommentRules } from "./directive-comment-rules.ts";
import { importRestrictionRules } from "./import-restriction-rules.ts";
import { importXRules } from "./import-x-rules.ts";
import { duplicateAndConflictRules } from "./rule-exceptions.ts";
import { sourceRules } from "./source-rules.ts";
import { syntaxRules } from "./syntax-rules.ts";
import { testRules } from "./test-rules.ts";
import { toolingRules } from "./tooling-rules.ts";
import { typescriptRules } from "./typescript-rules.ts";
import { unicornRules } from "./unicorn-rules.ts";

const MAX_COMPLEXITY = 8;

const loveConfigs = defineConfig(
  // @ts-expect-error TS2345: eslint-config-love uses typescript-eslint LanguageOptions without a string index signature. https://github.com/typescript-eslint/typescript-eslint/issues/11543
  love,
);

export const policyConfigs = defineConfig(
  eslint.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  {
    plugins: {
      "simple-import-sort": simpleImportSort,
    },
    rules: {
      "simple-import-sort/exports": "error",
      "simple-import-sort/imports": "error",
    },
  },
  ...loveConfigs,
  ...importXRules,
  unicorn.configs.recommended,
  e18e.configs.recommended,
  sonarjsConfigs.recommended,
  {
    plugins: {
      // @ts-expect-error TS2322: The @typescript-eslint/utils rule context has members that the ESLint 10 rule context lacks, such as parserOptions and getAncestors.
      actalog,
    },
    rules: {
      "actalog/no-late-request-body-read": "error",
      "actalog/no-module-scope-http-client": "error",
      "actalog/no-query-client-props": "error",
      "actalog/no-silent-test-prerequisite": "error",
      "actalog/prefetch-route-data-without-waiting": "error",
      "actalog/require-backend-request-signal": "error",
      "actalog/require-colocated-test": "error",
      "actalog/require-ky-json-schema": "error",
      "actalog/require-relative-backend-path": "error",
      "actalog/require-strict-msw-server": "error",
      "actalog/use-effect-in-custom-hook": "error",
      "actalog/use-shared-render-helper": "error",
    },
  },
  eslintReact.configs["strict-type-checked"],
  reactHooks.configs.flat["recommended-latest"],
  reactYouMightNotNeedAnEffect.configs.strict,
  {
    plugins: {
      "jsx-a11y-x": jsxA11yX,
    },
    rules: {
      ...jsxA11yX.configs.strict.rules,
      "jsx-a11y-x/anchor-has-content": [
        "error",
        {
          components: ["Link", "NavLink"],
        },
      ],
    },
  },
  pluginRouter.configs["flat/recommended"],
  pluginStart.configs["flat/recommended"],
  pluginQuery.configs["flat/recommended-strict"],
  eslintPluginZod.configs.strict,
  eslintPluginZod.configs.stylistic,
  {
    plugins: {
      regexp,
    },
    rules: {
      // These checks prevent misleading captures and ineffective regex operations.
      "regexp/no-misleading-capturing-group": "error",
      "regexp/no-useless-assertions": "error",
      "regexp/no-missing-g-flag": "error",
    },
  },
  {
    plugins: {
      "no-unsanitized": noUnsanitized,
    },
    rules: {
      // HTML sinks need sanitized values to prevent injection.
      "no-unsanitized/method": "error",
      "no-unsanitized/property": "error",
    },
  },
  {
    plugins: {
      "better-tailwindcss": betterTailwindcss,
    },
    settings: {
      "better-tailwindcss": {
        // Tailwind v4 reads the theme and plugins from the CSS entry point.
        entryPoint: "src/app.css",
      },
    },
    rules: {
      // Invalid, conflicting, or partial classes can leave the UI without its styles.
      "better-tailwindcss/no-unknown-classes": "error",
      "better-tailwindcss/no-conflicting-classes": "error",
      "better-tailwindcss/no-concatenated-classes": "error",
    },
  },
  {
    files: ["src/**/*.tsx"],
    rules: {
      // Explicit keys and names make component identity clear.
      "@eslint-react/no-duplicate-key": "error",
      "@eslint-react/no-implicit-key": "error",
      "@eslint-react/no-missing-component-display-name": "error",
      "@eslint-react/dom-no-unknown-property": "error",
      // Native controls and valid labels keep the UI accessible.
      "jsx-a11y-x/anchor-ambiguous-text": "error",
      "jsx-a11y-x/control-has-associated-label": [
        "error",
        {
          ignoreElements: [
            "audio",
            "canvas",
            "embed",
            "input",
            "textarea",
            "tr",
            "video",
          ],
          ignoreRoles: [
            "grid",
            "listbox",
            "menu",
            "menubar",
            "radiogroup",
            "row",
            "tablist",
            "toolbar",
            "tree",
            "treegrid",
          ],
        },
      ],
      "jsx-a11y-x/lang": "error",
      "jsx-a11y-x/no-aria-hidden-on-focusable": "error",
      "jsx-a11y-x/prefer-tag-over-role": "error",
    },
  },
  {
    languageOptions: {
      parserOptions: {
        tsconfigRootDir: path.join(import.meta.dirname, ".."),
      },
    },
    rules: {
      // Explicit returns and numeric conversion prevent silent value errors.
      "getter-return": SEVERITY_LEVELS.Error,
      "no-implicit-coercion": [
        SEVERITY_LEVELS.Error,
        {
          boolean: false,
          number: true,
          string: false,
        },
      ],
      // Distinct bindings and trailing defaults keep argument use clear.
      [`${PLUGIN_NAMES.TypescriptESLint}/default-param-last`]:
        SEVERITY_LEVELS.Error,
      [`${PLUGIN_NAMES.TypescriptESLint}/no-shadow`]: SEVERITY_LEVELS.Error,
      [`${PLUGIN_NAMES.Unicorn}/consistent-destructuring`]:
        SEVERITY_LEVELS.Error,
      // Promise APIs and strict assertions give Node calls clear contracts.
      [`${PLUGIN_NAMES.Node}/prefer-import/assert-strict`]:
        SEVERITY_LEVELS.Error,
      [`${PLUGIN_NAMES.Node}/prefer-promises/dns`]: SEVERITY_LEVELS.Error,
      [`${PLUGIN_NAMES.Node}/prefer-promises/fs`]: SEVERITY_LEVELS.Error,
      [`${PLUGIN_NAMES.Unicorn}/prefer-import-meta-properties`]:
        SEVERITY_LEVELS.Error,
      // Direct modules and used properties keep dependencies visible.
      [`${PLUGIN_NAMES.Unicorn}/no-barrel-files`]: SEVERITY_LEVELS.Error,
      [`${PLUGIN_NAMES.Unicorn}/no-unused-properties`]: SEVERITY_LEVELS.Error,
      // Safe DOM calls prevent HTML injection.
      [`${PLUGIN_NAMES.Unicorn}/no-unsafe-dom-html`]: SEVERITY_LEVELS.Error,
      // A shared collator avoids allocation in each sort comparison.
      [`${PLUGIN_NAMES.E18e}/prefer-static-collator`]: SEVERITY_LEVELS.Error,
      // Block declarations and iterable keys can behave unlike their intent.
      [`${PLUGIN_NAMES.SonarJS}/no-function-declaration-in-block`]:
        SEVERITY_LEVELS.Error,
      [`${PLUGIN_NAMES.SonarJS}/no-for-in-iterable`]: SEVERITY_LEVELS.Error,

      ...directiveCommentRules,

      ...duplicateAndConflictRules,

      ...typescriptRules,
      "arrow-body-style": SEVERITY_LEVELS.Off,
      ...syntaxRules,
      "react-hooks/exhaustive-deps": SEVERITY_LEVELS.Error,
      [`${PLUGIN_NAMES.SonarJS}/cognitive-complexity`]: [
        SEVERITY_LEVELS.Error,
        MAX_COMPLEXITY,
      ],
      [`${PLUGIN_NAMES.SonarJS}/no-commented-code`]: SEVERITY_LEVELS.Error,
      ...unicornRules,
      [`${PLUGIN_NAMES.Promise}/prefer-catch`]: SEVERITY_LEVELS.Error,
      complexity: [
        SEVERITY_LEVELS.Error,
        {
          variant: "modified",
          max: MAX_COMPLEXITY,
        },
      ],
      // The project requires loose equality against null.
      // One comparison then covers both null and undefined.
      eqeqeq: [
        SEVERITY_LEVELS.Error,
        "always",
        {
          null: "never",
        },
      ],
    },
  },
  ...sourceRules,
  ...toolingRules,
  ...testRules,
  {
    // TanStack route file and directory names stay exempt.
    files: ["**/*.{js,jsx,ts,tsx,mjs,cjs,mts,cts}"],
    ignores: ["src/routes/**"],
    rules: {
      [`${PLUGIN_NAMES.Unicorn}/filename-case`]: [
        SEVERITY_LEVELS.Error,
        {
          case: "kebabCase",
          checkDirectories: true,
          // Unicorn checks paths relative to cwd. Check every folder below it.
          directoryRoots: [],
        },
      ],
    },
  },
  ...importRestrictionRules,
  globalIgnores([
    ".output/",
    ".vercel/",
    "coverage/",
    "eslint-plugin-actalog/fixtures/",
    "playwright-report/",
    "src/routeTree.gen.ts",
    "test-results/",
  ]),
);
