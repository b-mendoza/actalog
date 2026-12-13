export const PLUGIN_NAMES = {
  Actalog: "actalog",
  BetterTailwindcss: "better-tailwindcss",
  E18e: "e18e",
  ESLintCommunityComments: "@eslint-community/eslint-comments",
  ESLintReact: "@eslint-react",
  ImportX: "import-x",
  JSXA11yX: "jsx-a11y-x",
  Neverthrow: "neverthrow",
  Node: "n",
  NoUnsanitized: "no-unsanitized",
  Promise: "promise",
  ReactHooks: "react-hooks",
  Regexp: "regexp",
  SimpleImportSort: "simple-import-sort",
  SonarJS: "sonarjs",
  TestingLibrary: "testing-library",
  TypescriptESLint: "@typescript-eslint",
  Unicorn: "unicorn",
  Vitest: "vitest",
  Zod: "zod",
};

export const SEVERITY_LEVELS = Object.freeze({
  Error: 2,
  Off: 0,
});

export const testFiles = [
  "**/*.test.{ts,tsx,mts,mtsx,cts,ctsx,js,jsx,mjs,mjsx,cjs,cjsx}",
];
export const sourceFiles = ["src/**/*.ts", "src/**/*.tsx"];
export const sourceTestFiles = ["src/**/*.test.ts", "src/**/*.test.tsx"];
export const serverFiles = ["src/**/*.server.ts"];
