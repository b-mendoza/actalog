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
import noUnsanitized from "eslint-plugin-no-unsanitized";
import reactHooks from "eslint-plugin-react-hooks";
import reactYouMightNotNeedAnEffect from "eslint-plugin-react-you-might-not-need-an-effect";
import { configs as sonarjsConfigs } from "eslint-plugin-sonarjs";
import unicorn from "eslint-plugin-unicorn";
import eslintPluginZod from "eslint-plugin-zod";
import tseslint from "typescript-eslint";

import { actalogRules } from "./actalog-rules.ts";
import { PLUGIN_NAMES, SEVERITY_LEVELS } from "./constants.ts";
import { directiveCommentRules } from "./directive-comment-rules.ts";
import { importRestrictionRules } from "./import-restriction-rules.ts";
import { importXRules } from "./import-x-rules.ts";
import { jsxA11yRules } from "./jsx-a11y-rules.ts";
import { reactRules } from "./react-rules.ts";
import { regexpRules } from "./regexp-rules.ts";
import { duplicateAndConflictRules } from "./rule-exceptions.ts";
import { simpleImportSortRules } from "./simple-import-sort-rules.ts";
import { sourceRules } from "./source-rules.ts";
import { syntaxRules } from "./syntax-rules.ts";
import { tailwindcssRules } from "./tailwindcss-rules.ts";
import { testRules } from "./test-rules.ts";
import { toolingRules } from "./tooling-rules.ts";
import { typescriptRules } from "./typescript-rules.ts";
import { unicornRules } from "./unicorn-rules.ts";

const MAX_COMPLEXITY = 8;

const loveConfigs = defineConfig(
  // @ts-expect-error TS2345: eslint-config-love uses typescript-eslint LanguageOptions without a string index signature. https://github.com/typescript-eslint/typescript-eslint/issues/11543
  love,
);

// These are Oxlint rule ids. The corresponding ESLint rules stay on.
export const ESLINT_ONLY_RULES: ReadonlySet<string> = new Set([
  // Oxlint skips member-expression receivers.
  "unicorn/no-array-callback-reference",
  // Oxlint skips RegExp patterns held in constants.
  "no-misleading-character-class",
  // Oxlint does not report unnecessary String.raw tags on plain text.
  "unicorn/prefer-string-raw",
  // Oxlint skips match calls on string literals.
  "unicorn/prefer-regexp-test",
  // Oxlint skips directory names. ESLint checks them outside src/routes/.
  "unicorn/filename-case",
  // The migration drops the scoped ignores for import restrictions.
  "no-restricted-imports",
  // The migration cannot preserve the scope of test-only global restrictions.
  "no-restricted-globals",
  // Oxlint does not support syntax selectors.
  "no-restricted-syntax",
  // Oxlint skips re-exports, dynamic imports, and TypeScript import-equals.
  "import/no-absolute-path",

  // ESLint core parity failures.
  // Oxlint reports relational comparisons with null.
  "eqeqeq",
  // Oxlint misses loops that step in the wrong direction by a bigint.
  "for-direction",
  // Oxlint reports a getter-shaped property on a non-descriptor argument.
  "getter-return",
  // Oxlint misses computed console calls.
  "no-console",
  // Oxlint reports operators that use a shadowed undefined binding.
  "no-constant-binary-expression",
  // Oxlint reports a control character already decoded in a RegExp string.
  "no-control-regex",
  // Oxlint misses indirect calls through global.eval.
  "no-eval",
  // Oxlint misses assignments to the configured require global.
  "no-global-assign",
  // Oxlint misses irregular whitespace in regular expressions.
  "no-irregular-whitespace",
  // Oxlint misses decimal escapes after escaped line breaks.
  "no-nonoctal-decimal-escape",
  // Oxlint misses calls to non-callable globals such as Temporal.
  "no-obj-calls",
  // Oxlint reports calls to a shadowed RegExp binding.
  "no-regex-spaces",
  // Oxlint misses ambiguous line breaks before regexes with d or v flags.
  "no-unexpected-multiline",
  // Oxlint misses unreachable catch bodies after unconditional returns.
  "no-unreachable",
  // Oxlint misses optional-chain results spread into call arguments.
  "no-unsafe-optional-chaining",
  // Oxlint misses regex backreferences assembled from constants.
  "no-useless-backreference",
  // Oxlint misses var declarations in ambient TypeScript modules.
  "no-var",
  // Oxlint misses Math.pow calls with a parenthesized receiver.
  "prefer-exponentiation-operator",
  // Oxlint reports non-built-in Object.assign calls after reassignment.
  "prefer-object-spread",
  // Oxlint misses computed calls to Number.parseInt.
  "radix",

  // Node parity failures.
  // Oxlint misses concatenation with import.meta.dirname or .filename.
  "node/no-path-concat",

  // Vitest parity failures.
  // Oxlint misses tests skipped with an options object.
  "vitest/no-disabled-tests",
  // Oxlint misses tests focused with an options object.
  "vitest/no-focused-tests",
  // Oxlint reports assertions inside vi.defineHelper.
  "vitest/no-standalone-expect",
  // Oxlint misses assertions nested under describe.concurrent.
  "vitest/require-local-test-context-for-concurrent-snapshots",
  // Oxlint reports valid expect.assert calls.
  "vitest/valid-expect",
  // Oxlint misses assertions in an unreturned promise.
  "vitest/valid-expect-in-promise",
  // Oxlint misses pending tests marked by the API or an options object.
  "vitest/warn-todo",

  // JSX accessibility parity failures.
  // Oxlint misses a false alt expression.
  "jsx-a11y/alt-text",
  // Oxlint misses a bare aria-label attribute.
  "jsx-a11y/aria-proptypes",
  // Oxlint reports valid document header and footer roles.
  "jsx-a11y/aria-role",
  // Oxlint reports empty autocomplete attributes.
  "jsx-a11y/autocomplete-valid",
  // Oxlint misses non-focusable progress bars with click handlers.
  "jsx-a11y/interactive-supports-focus",
  // Oxlint misses table rows with a presentation role.
  "jsx-a11y/no-interactive-element-to-noninteractive-role",
  // Oxlint reports click handlers on progress bars.
  "jsx-a11y/no-noninteractive-element-interactions",
  // Oxlint misses lists with a menu role.
  "jsx-a11y/no-noninteractive-element-to-interactive-role",
  // Oxlint misses tab indices on noninteractive tab panels.
  "jsx-a11y/no-noninteractive-tabindex",
  // Oxlint misses context-menu handlers on static elements.
  "jsx-a11y/no-static-element-interactions",
  // Oxlint reports required ARIA props on custom components.
  "jsx-a11y/role-has-required-aria-props",
  // Oxlint misses unsupported ARIA props on document roles.
  "jsx-a11y/role-supports-aria-props",
]);

export const policyConfigs = defineConfig(
  eslint.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  ...simpleImportSortRules,
  ...loveConfigs,
  ...importXRules,
  unicorn.configs.recommended,
  e18e.configs.recommended,
  sonarjsConfigs.recommended,
  ...actalogRules,
  eslintReact.configs["strict-type-checked"],
  reactHooks.configs.flat["recommended-latest"],
  reactYouMightNotNeedAnEffect.configs.strict,
  ...jsxA11yRules,
  pluginRouter.configs["flat/recommended"],
  pluginStart.configs["flat/recommended"],
  pluginQuery.configs["flat/recommended-strict"],
  eslintPluginZod.configs.strict,
  eslintPluginZod.configs.stylistic,
  ...regexpRules,
  {
    // @ts-expect-error TS2322: eslint-plugin-no-unsanitized configs use @types/eslint 9 LanguageOptions without a string index signature.
    plugins: {
      [PLUGIN_NAMES.NoUnsanitized]: noUnsanitized,
    },
    rules: {
      // HTML sinks need sanitized values to prevent injection.
      [`${PLUGIN_NAMES.NoUnsanitized}/method`]: SEVERITY_LEVELS.Error,
      [`${PLUGIN_NAMES.NoUnsanitized}/property`]: SEVERITY_LEVELS.Error,
    },
  },
  ...tailwindcssRules,
  ...reactRules,
  {
    linterOptions: {
      reportUnusedDisableDirectives: "error",
    },
    languageOptions: {
      parserOptions: {
        projectService: true,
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
      [`${PLUGIN_NAMES.Unicorn}/prefer-string-raw`]: SEVERITY_LEVELS.Error,
      [`${PLUGIN_NAMES.Unicorn}/no-array-callback-reference`]:
        SEVERITY_LEVELS.Error,
      "no-misleading-character-class": SEVERITY_LEVELS.Error,
      [`${PLUGIN_NAMES.Unicorn}/prefer-regexp-test`]: SEVERITY_LEVELS.Error,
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
