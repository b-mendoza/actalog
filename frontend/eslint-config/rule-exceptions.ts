import type { Linter } from "eslint";

import { PLUGIN_NAMES, SEVERITY_LEVELS } from "./constants.ts";

export const duplicateAndConflictRules = {
  /**
   * These rules duplicate enabled core, unicorn, or typescript-eslint rules.
   * Core `prefer-object-has-own` covers `e18e/prefer-object-has-own`.
   * `unicorn/prefer-url-can-parse` covers `e18e/prefer-url-canparse`.
   * `@typescript-eslint/prefer-regexp-exec` covers `sonarjs/prefer-regexp-exec`.
   * `e18e/prefer-string-fromcharcode` and `e18e/prefer-array-fill` instead
   * conflict with `unicorn/prefer-code-point` and `unicorn/no-array-from-fill`.
   */
  "e18e/prefer-array-at": "off",
  "e18e/prefer-array-fill": "off",
  "e18e/prefer-array-some": "off",
  "e18e/prefer-array-to-reversed": "off",
  "e18e/prefer-array-to-sorted": "off",
  "e18e/prefer-date-now": "off",
  "e18e/prefer-includes": "off",
  "e18e/prefer-nullish-coalescing": "off",
  "e18e/prefer-object-has-own": "off",
  "e18e/prefer-spread-syntax": "off",
  "e18e/prefer-string-fromcharcode": "off",
  "e18e/prefer-url-canparse": "off",
  "sonarjs/prefer-regexp-exec": "off",

  // These rules prefer patterns that other enabled rules forbid.
  "unicorn/prefer-switch": "off",
  "unicorn/no-typeof-undefined": "off",
  "no-extra-boolean-cast": "off",
  "unicorn/no-useless-boolean-cast": "off",
  "@typescript-eslint/non-nullable-type-assertion-style": "off",

  // Array.from does not pass the array as the third callback argument.
  "e18e/prefer-array-from-map": "off",

  // These rules can crash lint or change program behavior with an autofix.
  "sonarjs/no-regex-spaces": "off",
  "e18e/prefer-array-to-spliced": "off",

  // Other enabled rules report the same code.
  "@eslint-react/error-boundaries": "off",
  "@eslint-react/exhaustive-deps": "off",
  "@eslint-react/purity": "off",
  "@eslint-react/rules-of-hooks": "off",
  "@eslint-react/set-state-in-render": "off",
  "@eslint-react/static-components": "off",
  "@eslint-react/unsupported-syntax": "off",
  "@eslint-react/use-memo": "off",
  "@eslint-react/no-leaked-conditional-rendering": "off",
  "sonarjs/jsx-no-leaked-render": "off",
  "sonarjs/no-hook-setter-in-body": "off",
  "@eslint-react/jsx-no-children-prop-with-children": "off",
  "@eslint-react/dom-no-dangerously-set-innerhtml-with-children": "off",
  "@typescript-eslint/no-import-type-side-effects": "off",
  "sonarjs/unused-import": "off",
  "sonarjs/no-unused-vars": "off",
  "e18e/prefer-regex-test": "off",
  "sonarjs/prefer-native-lodash-alternative": "off",
  "sonarjs/no-undefined-argument": "off",
  "@eslint-community/eslint-comments/no-unused-enable": "off",
  "operator-assignment": "off",
  "unicorn/no-useless-concat": "off",
  "unicorn/no-unnecessary-await": "off",
  "unicorn/no-this-assignment": "off",
  "unicorn/no-unnecessary-boolean-comparison": "off",
  "unicorn/no-useless-coercion": "off",
  "@typescript-eslint/prefer-for-of": "off",
  "unicorn/prefer-string-starts-ends-with": "off",
  "@typescript-eslint/require-array-sort-compare": "off",
  "sonarjs/no-alphabetical-sort": "off",
  "promise/no-return-wrap": "off",
  "unicorn/prefer-then-catch": "off",
  "no-new-wrappers": "off",
  "no-new-native-nonconstructor": "off",
  "sonarjs/no-primitive-wrappers": "off",
  "unicorn/no-new-buffer": "off",
  "sonarjs/deprecation": "off",
  "unicorn/no-magic-array-flat-depth": "off",
  "no-empty-character-class": "off",
  "no-invalid-regexp": "off",
  "unicorn/no-nested-ternary": "off",
  "sonarjs/call-argument-line": "off",
  "sonarjs/constructor-for-side-effects": "off",
  "sonarjs/no-unthrown-error": "off",
  "sonarjs/function-inside-loop": "off",
  "sonarjs/generator-without-yield": "off",
  "sonarjs/no-labels": "off",
  "sonarjs/no-array-delete": "off",
  "sonarjs/no-collection-size-mischeck": "off",
  "sonarjs/no-dead-store": "off",
  "sonarjs/no-delete-var": "off",
  "sonarjs/no-duplicate-in-composite": "off",
  "sonarjs/no-extra-arguments": "off",
  // Native core rules already report these cases.
  [`${PLUGIN_NAMES.SonarJS}/no-global-this`]: SEVERITY_LEVELS.Off,
  [`${PLUGIN_NAMES.SonarJS}/no-gratuitous-expressions`]: SEVERITY_LEVELS.Off,
  [`${PLUGIN_NAMES.SonarJS}/no-identical-conditions`]: SEVERITY_LEVELS.Off,
  [`${PLUGIN_NAMES.SonarJS}/no-misleading-array-reverse`]: SEVERITY_LEVELS.Off,
  [`${PLUGIN_NAMES.SonarJS}/no-misleading-character-class`]:
    SEVERITY_LEVELS.Off,
  [`${PLUGIN_NAMES.SonarJS}/no-redundant-jump`]: SEVERITY_LEVELS.Off,
  [`${PLUGIN_NAMES.SonarJS}/no-use-of-empty-return-value`]: SEVERITY_LEVELS.Off,
  [`${PLUGIN_NAMES.SonarJS}/no-useless-catch`]: SEVERITY_LEVELS.Off,
  [`${PLUGIN_NAMES.SonarJS}/prefer-single-boolean-return`]: SEVERITY_LEVELS.Off,
  [`${PLUGIN_NAMES.SonarJS}/updated-const-var`]: SEVERITY_LEVELS.Off,
} satisfies Linter.RulesRecord;
