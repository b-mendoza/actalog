import { describe, it, vi } from "vitest";

import { runParityCommand } from "./parity-test-helpers.ts";

// These tests run the real CLI entry, capture workers, and linters in child processes.
const PARITY_TEST_TIMEOUT_MS = 30_000;
vi.setConfig({ testTimeout: PARITY_TEST_TIMEOUT_MS });

const REPORT_LINE_RE =
  /^(?:MISS:|FALSE POSITIVE:|PINNED DROP:|Stale accepted-difference entries:|Rules with zero matching-option coverage:)/mv;

const COMMAND_PASSED = {
  cacheIntact: true,
  code: 0,
  signal: null,
  staging: [],
};
const STALE_ZERO = "Stale accepted-difference entries: 0";
const NO_VAR_TEST_FILE = "tests/lib/rules/no-var.js";
const NO_IMPLICIT_GLOBALS_TEST_FILE = "tests/lib/rules/no-implicit-globals.js";
const NO_EMPTY_FILE_TEST_FILE = "test/no-empty-file.js";

const ruleSuite = (valid: readonly unknown[], invalid: readonly unknown[]) =>
  `const { RuleTester } = require("eslint"); new RuleTester().run("rule", {}, { valid: ${JSON.stringify(valid)}, invalid: ${JSON.stringify(invalid)} });`;

const modeSensitiveAwaitCase = {
  code: "var v = 1; await(1);",
  filename: "fixture.js",
  languageOptions: { sourceType: "module" },
};
const namedModuleCase = {
  code: "var v = 1; export {};",
  filename: "fixture.js",
  languageOptions: { sourceType: "module" },
};
const namedScriptCjsCase = {
  code: "var v = 1;",
  filename: "fixture.cjs",
  languageOptions: { sourceType: "script" },
};
const emptyJsFileCase = {
  code: "",
  filename: "empty.js",
};
const topLevelReturnCjsCase = {
  code: "return 1;",
  filename: "fixture.cjs",
};
const moduleExportWithoutMarkerCase = {
  code: "/* oxlint-disable */\nexport const ok = 1;",
  filename: "fixture.js",
  languageOptions: { sourceType: "module" },
};
const jsxModuleInCjsCase = {
  code: "export {};",
  filename: "fixture.cjs",
  languageOptions: {
    parserOptions: { ecmaFeatures: { jsx: true } },
    sourceType: "module",
  },
};
const supportedTsSiblingCase = {
  code: "export const ok = 1;",
  filename: "ok.ts",
};
const uppercaseTsFileCase = {
  code: "",
  filename: "FILE.TS",
};
const unknownExtensionVariableCase = {
  code: "var v = 1;",
  filename: "fixture.vue",
};
const unknownExtensionModuleVariableCase = {
  code: "var v = 1;",
  filename: "fixture.vue",
  languageOptions: { sourceType: "module" },
};
const unnamedVariableCase = "var v = 1;";
const unnamedCommonjsReturnCase = {
  code: "return 1;",
  languageOptions: { sourceType: "commonjs" },
};
const unnamedScriptVariableCase = {
  code: "var v = 1;",
  languageOptions: { sourceType: "script" },
};

const SOURCE_MODE_CASES = [
  [
    "keeps a named JavaScript module with an export",
    {
      adapter: "eslint",
      filePath: NO_IMPLICIT_GLOBALS_TEST_FILE,
      invalid: [],
      rule: "no-implicit-globals",
      uncoveredCount: 0,
      valid: [namedModuleCase],
    },
  ],
  [
    "excludes a named cjs script when CommonJS changes the verdict",
    {
      adapter: "eslint",
      filePath: NO_IMPLICIT_GLOBALS_TEST_FILE,
      invalid: [namedScriptCjsCase],
      rule: "no-implicit-globals",
      uncoveredCount: 1,
      valid: [],
    },
  ],
  [
    "excludes a mode change that changes the verdict",
    {
      adapter: "eslint",
      filePath: NO_IMPLICIT_GLOBALS_TEST_FILE,
      invalid: [],
      rule: "no-implicit-globals",
      uncoveredCount: 1,
      valid: [modeSensitiveAwaitCase],
    },
  ],
  [
    "keeps a mode change with a stable verdict",
    {
      adapter: "unicorn",
      filePath: NO_EMPTY_FILE_TEST_FILE,
      invalid: [emptyJsFileCase],
      rule: "unicorn/no-empty-file",
      uncoveredCount: 0,
      valid: [],
    },
  ],
  [
    "does not infer CommonJS from a cjs filename",
    {
      adapter: "eslint",
      filePath: NO_VAR_TEST_FILE,
      invalid: [],
      rule: "no-var",
      uncoveredCount: 1,
      valid: [topLevelReturnCjsCase],
    },
  ],
  [
    "excludes JavaScript without a mode marker",
    {
      adapter: "eslint",
      filePath: NO_VAR_TEST_FILE,
      invalid: [],
      rule: "no-var",
      uncoveredCount: 1,
      valid: [moduleExportWithoutMarkerCase],
    },
  ],
  [
    "does not count an Oxlint parse error as a difference",
    {
      adapter: "eslint",
      filePath: NO_VAR_TEST_FILE,
      invalid: [],
      rule: "no-var",
      uncoveredCount: 1,
      valid: [jsxModuleInCjsCase],
    },
  ],
  [
    "keeps a supported sibling of an uppercase extension",
    {
      adapter: "unicorn",
      filePath: NO_EMPTY_FILE_TEST_FILE,
      invalid: [uppercaseTsFileCase],
      rule: "unicorn/no-empty-file",
      uncoveredCount: 0,
      valid: [supportedTsSiblingCase],
    },
  ],
  [
    "leaves an uppercase-only rule uncovered",
    {
      adapter: "unicorn",
      filePath: NO_EMPTY_FILE_TEST_FILE,
      invalid: [uppercaseTsFileCase],
      rule: "unicorn/no-empty-file",
      uncoveredCount: 1,
      valid: [],
    },
  ],
  [
    "does not force an unknown extension to module mode",
    {
      adapter: "eslint",
      filePath: NO_IMPLICIT_GLOBALS_TEST_FILE,
      invalid: [],
      rule: "no-implicit-globals",
      uncoveredCount: 1,
      valid: [unknownExtensionVariableCase],
    },
  ],
  [
    "honors explicit module mode for an unknown extension",
    {
      adapter: "eslint",
      filePath: NO_IMPLICIT_GLOBALS_TEST_FILE,
      invalid: [],
      rule: "no-implicit-globals",
      uncoveredCount: 0,
      valid: [unknownExtensionModuleVariableCase],
    },
  ],
  [
    "uses module mode for unnamed JavaScript by default",
    {
      adapter: "eslint",
      filePath: NO_IMPLICIT_GLOBALS_TEST_FILE,
      invalid: [],
      rule: "no-implicit-globals",
      uncoveredCount: 0,
      valid: [unnamedVariableCase],
    },
  ],
  [
    "preserves unnamed CommonJS mode",
    {
      adapter: "eslint",
      filePath: NO_VAR_TEST_FILE,
      invalid: [],
      rule: "no-var",
      uncoveredCount: 0,
      valid: [unnamedCommonjsReturnCase],
    },
  ],
  [
    "preserves unnamed script mode",
    {
      adapter: "eslint",
      filePath: NO_IMPLICIT_GLOBALS_TEST_FILE,
      invalid: [unnamedScriptVariableCase],
      rule: "no-implicit-globals",
      uncoveredCount: 0,
      valid: [],
    },
  ],
] as const;

describe.concurrent("oxlint-parity CLI command source mode", () => {
  it.for(SOURCE_MODE_CASES)(
    "%s",
    async ([, spec], { expect, onTestFinished }) => {
      const { stderr, stdout, ...actual } = await runParityCommand({
        accepted: {
          entries: [],
          pinnedCounts: {
            [spec.adapter]: spec.valid.length + spec.invalid.length,
          },
        },
        config: { rules: { [spec.rule]: "error" } },
        files: {
          [spec.adapter]: {
            [spec.filePath]: ruleSuite(spec.valid, spec.invalid),
          },
        },
        onCleanup: onTestFinished,
      });

      const stdoutLines =
        stdout.length === 0 ? [] : stdout.trimEnd().split("\n");

      expect(actual).toEqual(COMMAND_PASSED);
      expect(stdoutLines).toEqual([
        STALE_ZERO,
        `Rules with zero matching-option coverage: ${String(spec.uncoveredCount)}`,
      ]);
      expect(stderr).toContain(`[${spec.adapter}] ensuring upstream source...`);
      expect(stderr).not.toMatch(REPORT_LINE_RE);
    },
  );
});
