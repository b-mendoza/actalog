export type EslintOwner = [
  nativeRule: string,
  eslintRule: string,
  file: string,
];

export const eslintOnlyOwners: readonly EslintOwner[] = [
  ...[
    "unicorn/no-array-callback-reference",
    "no-misleading-character-class",
    "unicorn/prefer-string-raw",
    "unicorn/prefer-regexp-test",
    "unicorn/filename-case",
    "no-restricted-imports",
    "no-restricted-syntax",
    "eqeqeq",
  ].map((id): EslintOwner => [id, id, "src/start.ts"]),
  [
    "no-restricted-globals",
    "no-restricted-globals",
    "src/example.mod.test.tsx",
  ],
  ["import/no-absolute-path", "import-x/no-absolute-path", "src/start.ts"],
  ["node/no-path-concat", "n/no-path-concat", "scripts/write-oxlintrc.ts"],
  ["jsx-a11y/aria-role", "jsx-a11y-x/aria-role", "src/router.tsx"],
  [
    "typescript/no-mixed-enums",
    "@typescript-eslint/no-mixed-enums",
    "src/start.ts",
  ],
  [
    "vitest/no-focused-tests",
    "vitest/no-focused-tests",
    "src/example.mod.test.tsx",
  ],
];

export const distinctRulePairs: Record<string, string> = {
  // SonarJS also checks RegExp patterns held in constants.
  "sonarjs/no-control-regex": "no-control-regex",
  // SonarJS reports fallthrough with a marker inside a case block. Oxlint accepts it.
  "sonarjs/no-fallthrough": "no-fallthrough",
  // React checks hook dependency arrays. TanStack checks query keys against query functions.
  "@tanstack/query/exhaustive-deps": "react/exhaustive-deps",
  // Unicorn also checks local default exports. The import rule also checks type imports.
  "unicorn/no-named-default": "import/no-named-default",
  // Unicorn checks lastIndexOf and some. The type-aware rule also checks RegExp.test calls.
  "unicorn/prefer-includes": "typescript/prefer-includes",
  // Unicorn checks iterable copies. The core rule checks calls to Function.apply.
  "unicorn/prefer-spread": "prefer-spread",
  // Unicorn needs a known, non-global RegExp. The type-aware rule also checks strings.
  "unicorn/prefer-regexp-exec": "typescript/prefer-regexp-exec",
  // React X catches setters in IIFEs. Oxlint follows calls to async functions.
  "@eslint-react/set-state-in-effect": "react/set-state-in-effect",
  // React X globals catches property writes that Oxlint assigns to immutability.
  "@eslint-react/globals": "react/globals",
  // React X tracks nested writes through spreads. Oxlint tracks direct aliases.
  "@eslint-react/immutability": "react/immutability",
  // React X checks repeated initialization. Oxlint checks destructuring in render.
  "@eslint-react/refs": "react/refs",
};
