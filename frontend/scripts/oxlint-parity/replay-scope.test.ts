import path from "node:path";

import { describe, expect, it, onTestFinished, vi } from "vitest";

import {
  createOxlintLauncher,
  runInProcessParity,
} from "./parity-test-helpers.ts";

// These tests run real capture workers and linters as child processes.
const PARITY_TEST_TIMEOUT_MS = 30_000;
vi.setConfig({ testTimeout: PARITY_TEST_TIMEOUT_MS });

const FRONTEND_DIRECTORY = path.resolve(import.meta.dirname, "../..");
const REAL_OXLINT_BIN = path.join(
  FRONTEND_DIRECTORY,
  "node_modules/.bin/oxlint",
);
const QUOTED_REAL_OXLINT_BIN = REAL_OXLINT_BIN.replaceAll(
  "'",
  String.raw`'\''`,
);
const SINGLE_CASE_OXLINT_LAUNCHER = `#!/bin/sh\nexec '${QUOTED_REAL_OXLINT_BIN}' "$1" "$2" "$3" "$4" "$5/case-0"\n`;
const SOURCE_TYPE_SKIP_REASON =
  "Oxlint did not confirm a plain-JavaScript sourceType with the same ESLint verdict";
const MIXED_CASE_FILENAME_REASON =
  "Oxlint directory selection ignores mixed-case fixture extensions";

const TWO_VALID_NO_VAR_FILES = {
  eslint: {
    "tests/lib/rules/no-var.js":
      'const { RuleTester } = require("eslint"); new RuleTester().run("no-var", {}, { valid: ["const first = 1;", "const second = 2;"], invalid: [] });',
  },
};
const PARSE_ERROR_WITHOUT_MARKER_LAUNCHER = `#!/bin/sh\nprintf '%s\\n' '{"diagnostics":[{"filename":"case-0/fixture.js"}],"number_of_files":1}'\n`;
const PLAIN_JS_MODULE_NO_VAR_FILES = {
  eslint: {
    "tests/lib/rules/no-var.js":
      'const { RuleTester } = require("eslint"); new RuleTester().run("no-var", {}, { valid: [{ filename: "fixture.js", code: "export const ok = 1;", languageOptions: { sourceType: "module" } }], invalid: [] });',
  },
};

const REPLAY_SCOPE_SCENARIOS = [
  {
    captured: 6,
    compared: 5,
    eslintRuleId: "no-implicit-globals",
    filesByPlugin: {
      eslint: {
        "tests/lib/rules/no-implicit-globals.js": `
          const { RuleTester } = require("eslint");
          new RuleTester().run("no-implicit-globals", {}, {
            valid: [
              { code: "var v = 1; await(1);", filename: "fixture.js", languageOptions: { sourceType: "module" } },
              { code: "var v = 1;", languageOptions: { sourceType: "module" } },
              { code: "var defaultModule = 1;" },
              { code: "var v = 1; await using handle = null;", filename: "fixture.js", languageOptions: { sourceType: "module" } },
              { code: "var v = 1; export {};", filename: "fixture.js", languageOptions: { sourceType: "module" } },
            ],
            invalid: [
              { code: "var v = 1; await(1);", filename: "fixture.js", languageOptions: { sourceType: "script" }, errors: [{ messageId: "globalVar" }] },
            ],
          });`,
      },
    },
    label:
      "skips a named plain-JS module case whose mode Oxlint cannot preserve while comparing unnamed module and script cases",
    plugin: "eslint",
    ruleId: "no-implicit-globals",
    skipped: 1,
    unsupportedScopeSkips: [
      {
        caseCount: 1,
        reason: SOURCE_TYPE_SKIP_REASON,
        rule: "no-implicit-globals",
        scope: "sourceType",
      },
    ],
  },
  {
    captured: 1,
    compared: 1,
    eslintRuleId: "unicorn/no-empty-file",
    filesByPlugin: {
      unicorn: {
        "test/no-empty-file.js": `
          const { RuleTester } = require("eslint");
          new RuleTester().run("no-empty-file", {}, {
            valid: [],
            invalid: [{ filename: "empty.js", code: "", errors: [{ messageId: "no-empty-file" }] }],
          });`,
      },
    },
    label:
      "compares an empty named .js fixture when ESLint verdicts match across observed script and baseline module modes",
    plugin: "unicorn",
    ruleId: "unicorn/no-empty-file",
    skipped: 0,
    unsupportedScopeSkips: [],
  },
  {
    captured: 1,
    compared: 0,
    eslintRuleId: "no-var",
    filesByPlugin: {
      eslint: {
        "tests/lib/rules/no-var.js": `
          const { RuleTester } = require("eslint");
          new RuleTester().run("no-var", {}, {
            valid: [{ filename: "fixture.cjs", code: "return 1;" }],
            invalid: [],
          });`,
      },
    },
    label:
      "keeps a named .cjs fixture with omitted mode and top-level return as a baseline parse skip",
    plugin: "eslint",
    ruleId: "no-var",
    skipped: 1,
    unsupportedScopeSkips: [],
  },
  {
    captured: 2,
    compared: 0,
    eslintRuleId: "no-var",
    filesByPlugin: {
      eslint: {
        "tests/lib/rules/no-var.js": `
          const { RuleTester } = require("eslint");
          new RuleTester().run("no-var", {}, {
            valid: [
              { filename: "fixture.cjs", code: "export {};", languageOptions: { sourceType: "module" } },
              { filename: "omitted-mode.cjs", code: "export const ok = 1;" },
            ],
            invalid: [],
          });`,
      },
    },
    label:
      "reports a sourceType skip when a valid module case fails forced CommonJS parsing",
    plugin: "eslint",
    ruleId: "no-var",
    skipped: 2,
    unsupportedScopeSkips: [
      {
        caseCount: 2,
        reason: SOURCE_TYPE_SKIP_REASON,
        rule: "no-var",
        scope: "sourceType",
      },
    ],
  },
  {
    captured: 1,
    compared: 0,
    eslintRuleId: "no-var",
    filesByPlugin: {
      eslint: {
        "tests/lib/rules/no-var.js": `
          const { RuleTester } = require("eslint");
          new RuleTester().run("no-var", {}, {
            valid: [
              { filename: "fixture.js", code: "/* oxlint-disable */\\nexport const ok = 1;", languageOptions: { sourceType: "module" } },
            ],
            invalid: [],
          });`,
      },
    },
    label:
      "reports a sourceType skip instead of clean agreement when a staged .js fixture suppresses the mode marker",
    plugin: "eslint",
    ruleId: "no-var",
    skipped: 1,
    unsupportedScopeSkips: [
      {
        caseCount: 1,
        reason: SOURCE_TYPE_SKIP_REASON,
        rule: "no-var",
        scope: "sourceType",
      },
    ],
  },
  {
    captured: 2,
    compared: 1,
    eslintRuleId: "unicorn/no-empty-file",
    filesByPlugin: {
      unicorn: {
        "test/no-empty-file.js": `
          const { RuleTester } = require("eslint");
          new RuleTester().run("no-empty-file", {}, {
            valid: [{ filename: "ok.ts", code: "export const ok = 1;" }],
            invalid: [{ filename: "FILE.TS", code: "", errors: [{ messageId: "no-empty-file" }] }],
          });`,
      },
    },
    label:
      "skips mixed-case recognized extensions before staging while comparing valid siblings",
    plugin: "unicorn",
    ruleId: "unicorn/no-empty-file",
    skipped: 1,
    unsupportedScopeSkips: [
      {
        caseCount: 1,
        reason: MIXED_CASE_FILENAME_REASON,
        rule: "unicorn/no-empty-file",
        scope: "filename",
      },
    ],
  },
  {
    captured: 1,
    compared: 0,
    eslintRuleId: "unicorn/no-empty-file",
    filesByPlugin: {
      unicorn: {
        "test/no-empty-file.js": `
          const { RuleTester } = require("eslint");
          new RuleTester().run("no-empty-file", {}, {
            valid: [],
            invalid: [{ filename: "FILE.TS", code: "", errors: [{ messageId: "no-empty-file" }] }],
          });`,
      },
    },
    label:
      "reports a filename scope skip without failing when every case in a group has a mixed-case extension",
    plugin: "unicorn",
    ruleId: "unicorn/no-empty-file",
    skipped: 1,
    unsupportedScopeSkips: [
      {
        caseCount: 1,
        reason: MIXED_CASE_FILENAME_REASON,
        rule: "unicorn/no-empty-file",
        scope: "filename",
      },
    ],
  },
] as const;

describe("oxlint-parity replay scope", () => {
  it.each(REPLAY_SCOPE_SCENARIOS)(
    "$label",
    async ({
      captured,
      compared,
      eslintRuleId,
      filesByPlugin,
      plugin,
      ruleId,
      skipped,
      unsupportedScopeSkips,
    }) => {
      const report = await runInProcessParity({
        filesByPlugin,
        rules: { [ruleId]: "error" },
      });

      expect(report.evaluation.shouldFail).toBe(false);
      expect(report.pluginCoverage).toEqual([
        { captured, compared, plugin, skipped },
      ]);
      expect(report.ruleResults).toEqual([
        {
          comparedCount: compared,
          eslintRuleId,
          findings: [],
          matchingOptionComparedCount: compared,
          oxlintRuleId: ruleId,
          plugin,
          skippedCount: skipped,
          unsupportedOptionGroups: [],
          unsupportedScopeSkips,
        },
      ]);
    },
  );

  it("aborts when Oxlint lints fewer fixtures than staged", async () => {
    const oxlintBin = await createOxlintLauncher(
      SINGLE_CASE_OXLINT_LAUNCHER,
      onTestFinished,
    );

    const runPromise = runInProcessParity({
      filesByPlugin: TWO_VALID_NO_VAR_FILES,
      oxlintBin,
      rules: { "no-var": "error" },
    });

    await expect(runPromise).rejects.toThrow("Oxlint runner failed for no-var");
    await expect(runPromise).rejects.toThrow(
      "Oxlint linted 1 of 2 staged fixture files",
    );
  });

  it("keeps a plain-JS fixture with a missing marker and Oxlint parse error as a generic skip", async () => {
    const oxlintBin = await createOxlintLauncher(
      PARSE_ERROR_WITHOUT_MARKER_LAUNCHER,
      onTestFinished,
    );

    const report = await runInProcessParity({
      filesByPlugin: PLAIN_JS_MODULE_NO_VAR_FILES,
      oxlintBin,
      rules: { "no-var": "error" },
    });

    expect(report.evaluation.shouldFail).toBe(false);
    expect(report.pluginCoverage).toEqual([
      { captured: 1, compared: 0, plugin: "eslint", skipped: 1 },
    ]);
    expect(report.ruleResults).toEqual([
      {
        comparedCount: 0,
        eslintRuleId: "no-var",
        findings: [],
        matchingOptionComparedCount: 0,
        oxlintRuleId: "no-var",
        plugin: "eslint",
        skippedCount: 1,
        unsupportedOptionGroups: [],
        unsupportedScopeSkips: [],
      },
    ]);
  });
});
