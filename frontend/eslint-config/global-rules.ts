import type { Linter } from "eslint";

import { duplicateAndConflictRules } from "./rule-exceptions.ts";

const MAX_COMPLEXITY = 8;

const lifecycleHookNamePattern =
  "^use(Mount|OnMount|Unmount|OnUnmount|DidMount|WillUnmount|EffectOnce|Once|Init|Initialize|FirstRender)([A-Z0-9_]|$)";

// Use the cooked value to include escaped characters in templates.
// esquery uses / to delimit regexes, so the patterns encode path slashes as \x2f.
const dynamicImportSelector = (pattern: string) =>
  `ImportExpression[source.value=/${pattern}/], ImportExpression[source.type='TemplateLiteral'][source.expressions.length=0][source.quasis.0.value.cooked=/${pattern}/]`;

const effectImportFormSelector = [
  "ImportDeclaration[source.value=/^effect\\x2f/]:matches([specifiers.length!=1], [specifiers.0.type!='ImportNamespaceSpecifier'])",
  "ExportNamedDeclaration[source.value=/^effect\\x2f/]",
  "ExportAllDeclaration[source.value=/^effect\\x2f/]",
  "TSImportEqualsDeclaration[moduleReference.type='TSExternalModuleReference'][moduleReference.expression.value=/^(?:effect(?:\\x2f|$)|@effect\\x2f)/]",
].join(", ");

const baseRestrictedSyntax = [
  {
    selector: "ClassDeclaration, ClassExpression",
    message:
      "This declaration uses class syntax. Replace it with plain functions and objects. Use a factory function such as `const createService = () => ({ run: () => true })` when code must create an object. Plain functions and objects keep dependencies and mutable state explicit. The rule has no class exceptions, including classes that extend `Error`.",
  },
  {
    selector: `FunctionDeclaration[id.name=/${lifecycleHookNamePattern}/], VariableDeclarator[id.type='Identifier'][id.name=/${lifecycleHookNamePattern}/][init.type=/^(ArrowFunctionExpression|FunctionExpression)$/]`,
    message:
      "This hook name describes mount timing instead of synchronized work. Name the hook for the external system it keeps in sync, for example `useWindowResize`.",
  },
  {
    selector: dynamicImportSelector(
      String.raw`^@tanstack\x2freact-query(?:\x2f|$)`,
    ),
    message:
      "Import @tanstack/react-query statically with named imports. A dynamic import exposes useQuery and hides it from the import restriction.",
  },
  {
    selector: dynamicImportSelector(
      String.raw`^(?:effect(?:\x2f|$)|@effect\x2f)`,
    ),
    message:
      'A dynamic Effect import hides the module boundary. Use a static namespace import such as `import * as Schema from "effect/Schema"` in the owning module.',
  },
  {
    selector: effectImportFormSelector,
    message:
      'Effect modules require namespace imports from their subpaths. Replace this import with `import * as Schema from "effect/Schema"` for schemas or `import * as Effect from "effect/Effect"` for programs. Do not import the package root or re-export its modules.',
  },
  {
    selector:
      "CallExpression[callee.type=/^(FunctionExpression|ArrowFunctionExpression)$/]",
    message:
      "An immediately invoked function hides a one-off operation behind an anonymous call. Declare a named function, then call that name. Keep anonymous callbacks inline only when you pass or store them.",
  },
];

const restrictedSyntax = [
  ...baseRestrictedSyntax,
  {
    selector: dynamicImportSelector(String.raw`^zod\x2f`),
    message:
      'Tooling uses the Zod package root. Replace this subpath with `import * as z from "zod"`.',
  },
];

export const sourceRestrictedSyntax = [
  ...baseRestrictedSyntax,
  {
    selector: dynamicImportSelector(String.raw`^zod(?:\x2f|$)`),
    message:
      'Application validation must use the shared Effect Schema contract. Replace Zod with `import * as Schema from "effect/Schema"` and derive the value type from schema.Type.',
  },
];

export const globalRules = {
  "getter-return": "error",
  "no-implicit-coercion": [
    "error",
    {
      boolean: false,
      number: true,
      string: false,
    },
  ],
  "@typescript-eslint/default-param-last": "error",
  "@typescript-eslint/no-shadow": "error",
  "unicorn/consistent-destructuring": "error",
  "n/prefer-import/assert-strict": "error",
  "n/prefer-promises/dns": "error",
  "n/prefer-promises/fs": "error",
  "unicorn/prefer-import-meta-properties": "error",
  "unicorn/no-barrel-files": "error",
  "unicorn/no-unused-properties": "error",
  "unicorn/no-unsafe-dom-html": "error",
  "e18e/prefer-static-collator": "error",
  "sonarjs/no-function-declaration-in-block": "error",
  "sonarjs/no-for-in-iterable": "error",

  // Line-level exceptions need a rule name and a reason for review.
  "@eslint-community/eslint-comments/no-use": [
    "error",
    {
      allow: ["eslint-disable-next-line", "oxlint-disable-next-line"],
      additionalDirectives: [
        "eslint-disable",
        "oxlint-disable",
        "oxlint-disable-line",
        "oxlint-disable-next-line",
        "oxlint-enable",
      ],
    },
  ],
  "@eslint-community/eslint-comments/require-description": [
    "error",
    {
      ignore: ["eslint-enable", "eslint-env"],
      additionalDirectives: ["oxlint-disable-next-line"],
    },
  ],
  // Fix React Doctor findings in the code instead of adding a disable comment.
  "no-warning-comments": [
    "error",
    {
      terms: ["react-doctor-disable"],
      location: "anywhere",
    },
  ],

  ...duplicateAndConflictRules,

  "@typescript-eslint/consistent-type-imports": [
    "error",
    {
      fixStyle: "separate-type-imports",
    },
  ],
  "@typescript-eslint/explicit-function-return-type": "off",
  // Keep the main arguments positional and put extra values in trailing options.
  // One object for all arguments hides the main arguments at each call site.
  "@typescript-eslint/max-params": [
    "error",
    {
      max: 3,
    },
  ],
  "@typescript-eslint/no-deprecated": "error",
  "@typescript-eslint/no-floating-promises": [
    "error",
    {
      checkThenables: true,
    },
  ],
  "@typescript-eslint/no-magic-numbers": [
    "error",
    {
      ignore: [-1, 0, 1],
      ignoreTypeIndexes: true,
    },
  ],
  "@typescript-eslint/no-misused-promises": [
    "error",
    {
      checksVoidReturn: false,
    },
  ],
  "@typescript-eslint/only-throw-error": [
    "error",
    {
      allow: [
        {
          from: "package",
          name: "NotFoundError",
          package: "@tanstack/router-core",
        },
      ],
    },
  ],
  "@typescript-eslint/prefer-destructuring": [
    "error",
    {
      array: false,
      object: true,
    },
    {
      enforceForRenamedProperties: false,
    },
  ],
  "@typescript-eslint/return-await": ["error", "in-try-catch"],
  "arrow-body-style": "off",
  "no-restricted-syntax": ["error", ...restrictedSyntax],
  "object-shorthand": "error",
  // Unused catch bindings conflict with optional catch binding guidance.
  "preserve-caught-error": ["error", { requireCatchParameter: false }],
  "react-hooks/exhaustive-deps": "error",
  "sonarjs/cognitive-complexity": ["error", MAX_COMPLEXITY],
  "sonarjs/no-commented-code": "error",
  // The scoped policy checks file and directory names outside routes.
  "unicorn/filename-case": "off",
  // mod follows file names; props and ref are React terms.
  // The ref-name rule also requires ref or a Ref suffix.
  "unicorn/name-replacements": [
    "error",
    {
      replacements: {
        mod: false,
        props: false,
        ref: false,
      },
    },
  ],
  // The project keeps * prefixes in documentation comments.
  "unicorn/no-asterisk-prefix-in-documentation-comments": "off",
  "unicorn/no-null": "off",
  "unicorn/text-encoding-identifier-case": [
    "error",
    {
      withDash: true,
    },
  ],
  "promise/prefer-catch": "error",
  complexity: [
    "error",
    {
      variant: "modified",
      max: MAX_COMPLEXITY,
    },
  ],
  // The project requires loose equality against null.
  // One comparison then covers both null and undefined.
  eqeqeq: [
    "error",
    "always",
    {
      null: "never",
    },
  ],
} satisfies Linter.RulesRecord;
