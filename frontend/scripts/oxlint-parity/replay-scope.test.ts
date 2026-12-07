import path from "node:path";

import { describe, expect, it, onTestFinished, vi } from "vitest";

import {
  createParityWorkspace,
  offlineRuleArguments,
  readCliReport,
  runParityProcess,
  writeCachedUpstreamArchive,
} from "./cli-test-workspace.ts";

// These tests start the parity CLI and linters as child processes.
const CLI_PROCESS_TIMEOUT_MS = 30_000;
vi.setConfig({ testTimeout: CLI_PROCESS_TIMEOUT_MS });

const NO_VAR_CONFIG = { "no-var": "error" };
const NO_IMPLICIT_GLOBALS_SOURCE_MODE_ARCHIVE = {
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
};
const EMPTY_NAMED_JS_ARCHIVE = {
  "test/no-empty-file.js": `
    const { RuleTester } = require("eslint");
    new RuleTester().run("no-empty-file", {}, {
      valid: [],
      invalid: [{ filename: "empty.js", code: "", errors: [{ messageId: "no-empty-file" }] }],
    });`,
};
const NAMED_CJS_TOP_LEVEL_RETURN_ARCHIVE = {
  "tests/lib/rules/no-var.js": `
    const { RuleTester } = require("eslint");
    new RuleTester().run("no-var", {}, {
      valid: [{ filename: "fixture.cjs", code: "return 1;" }],
      invalid: [],
    });`,
};
const FORCED_CJS_MODULE_PARSE_ERROR_ARCHIVE = {
  "tests/lib/rules/no-var.js": `
    const { RuleTester } = require("eslint");
    new RuleTester().run("no-var", {}, {
      valid: [
        { filename: "fixture.cjs", code: "export {};", languageOptions: { sourceType: "module" } },
        { filename: "omitted-mode.cjs", code: "export const ok = 1;" },
      ],
      invalid: [],
    });`,
};
const MISSING_MARKER_ARCHIVE = {
  "tests/lib/rules/no-var.js": `
    const { RuleTester } = require("eslint");
    new RuleTester().run("no-var", {}, {
      valid: [
        { filename: "fixture.js", code: "/* oxlint-disable */\\nexport const ok = 1;", languageOptions: { sourceType: "module" } },
      ],
      invalid: [],
    });`,
};
const MIXED_CASE_FILENAME_ARCHIVE = {
  "test/no-empty-file.js": `
    const { RuleTester } = require("eslint");
    new RuleTester().run("no-empty-file", {}, {
      valid: [{ filename: "ok.ts", code: "export const ok = 1;" }],
      invalid: [{ filename: "FILE.TS", code: "", errors: [{ messageId: "no-empty-file" }] }],
    });`,
};
const ALL_MIXED_CASE_FILENAME_ARCHIVE = {
  "test/no-empty-file.js": `
    const { RuleTester } = require("eslint");
    new RuleTester().run("no-empty-file", {}, {
      valid: [],
      invalid: [{ filename: "FILE.TS", code: "", errors: [{ messageId: "no-empty-file" }] }],
    });`,
};

describe("oxlint-parity replay scope", () => {
  it("skips a named plain-JS module case whose mode Oxlint cannot preserve while comparing unnamed module and script cases", async () => {
    const workspace = await createParityWorkspace(
      { "no-implicit-globals": "error" },
      { onCleanup: onTestFinished },
    );
    await writeCachedUpstreamArchive(
      workspace,
      "eslint",
      NO_IMPLICIT_GLOBALS_SOURCE_MODE_ARCHIVE,
    );

    const reportPath = path.join(workspace, "source-mode.json");
    const result = await runParityProcess(
      workspace,
      offlineRuleArguments("no-implicit-globals", reportPath),
    );

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("Unsupported-scope skips: 1");
    expect(result.stdout).toContain(
      "  UNSUPPORTED SCOPE: no-implicit-globals [sourceType] 1 case - Oxlint did not confirm a plain-JavaScript sourceType with the same ESLint verdict",
    );
    const report = await readCliReport(reportPath);
    expect(report.pluginCoverage).toEqual([
      { captured: 6, compared: 5, plugin: "eslint" },
    ]);
    expect(report.ruleResults).toEqual([
      {
        agreeCount: 5,
        findings: [],
        matchingOptionComparedCount: 5,
        oxlintRuleId: "no-implicit-globals",
        skippedCount: 1,
        unsupportedOptionGroups: [],
        unsupportedScopeSkips: [
          {
            caseCount: 1,
            reason:
              "Oxlint did not confirm a plain-JavaScript sourceType with the same ESLint verdict",
            rule: "no-implicit-globals",
            scope: "sourceType",
          },
        ],
      },
    ]);
  });

  it("compares an empty named .js fixture when ESLint verdicts match across observed script and baseline module modes", async () => {
    const workspace = await createParityWorkspace(
      { "unicorn/no-empty-file": "error" },
      { onCleanup: onTestFinished },
    );
    await writeCachedUpstreamArchive(
      workspace,
      "unicorn",
      EMPTY_NAMED_JS_ARCHIVE,
    );

    const reportPath = path.join(workspace, "empty-named-js.json");
    const result = await runParityProcess(
      workspace,
      offlineRuleArguments("unicorn/no-empty-file", reportPath),
    );

    expect(result.exitCode).toBe(0);
    const report = await readCliReport(reportPath);
    expect(report.pluginCoverage).toEqual([
      { captured: 1, compared: 1, plugin: "unicorn" },
    ]);
    expect(report.ruleResults).toEqual([
      {
        agreeCount: 1,
        findings: [],
        matchingOptionComparedCount: 1,
        oxlintRuleId: "unicorn/no-empty-file",
        skippedCount: 0,
        unsupportedOptionGroups: [],
        unsupportedScopeSkips: [],
      },
    ]);
  });

  it("keeps a named .cjs fixture with omitted mode and top-level return as a baseline parse skip", async () => {
    const workspace = await createParityWorkspace(NO_VAR_CONFIG, {
      onCleanup: onTestFinished,
    });
    await writeCachedUpstreamArchive(
      workspace,
      "eslint",
      NAMED_CJS_TOP_LEVEL_RETURN_ARCHIVE,
    );

    const reportPath = path.join(workspace, "cjs-top-level-return.json");
    const result = await runParityProcess(
      workspace,
      offlineRuleArguments("no-var", reportPath),
    );

    expect(result.exitCode).toBe(0);
    const report = await readCliReport(reportPath);
    expect(report.pluginCoverage).toEqual([
      { captured: 1, compared: 0, plugin: "eslint" },
    ]);
    expect(report.ruleResults).toEqual([
      {
        agreeCount: 0,
        findings: [],
        matchingOptionComparedCount: 0,
        oxlintRuleId: "no-var",
        skippedCount: 1,
        unsupportedOptionGroups: [],
        unsupportedScopeSkips: [],
      },
    ]);
  });

  it("reports a sourceType skip when a valid module case fails forced CommonJS parsing", async () => {
    const workspace = await createParityWorkspace(NO_VAR_CONFIG, {
      onCleanup: onTestFinished,
    });
    await writeCachedUpstreamArchive(
      workspace,
      "eslint",
      FORCED_CJS_MODULE_PARSE_ERROR_ARCHIVE,
    );

    const reportPath = path.join(workspace, "forced-cjs-parse-error.json");
    const result = await runParityProcess(
      workspace,
      offlineRuleArguments("no-var", reportPath),
    );

    expect(result.exitCode).toBe(0);
    const report = await readCliReport(reportPath);
    expect(report.pluginCoverage).toEqual([
      { captured: 2, compared: 0, plugin: "eslint" },
    ]);
    expect(report.ruleResults).toEqual([
      {
        agreeCount: 0,
        findings: [],
        matchingOptionComparedCount: 0,
        oxlintRuleId: "no-var",
        skippedCount: 2,
        unsupportedOptionGroups: [],
        unsupportedScopeSkips: [
          {
            caseCount: 2,
            reason:
              "Oxlint did not confirm a plain-JavaScript sourceType with the same ESLint verdict",
            rule: "no-var",
            scope: "sourceType",
          },
        ],
      },
    ]);
  });

  it("reports a sourceType skip instead of clean agreement when a staged .js fixture suppresses the mode marker", async () => {
    const workspace = await createParityWorkspace(NO_VAR_CONFIG, {
      onCleanup: onTestFinished,
    });
    await writeCachedUpstreamArchive(
      workspace,
      "eslint",
      MISSING_MARKER_ARCHIVE,
    );

    const reportPath = path.join(workspace, "missing-marker.json");
    const result = await runParityProcess(
      workspace,
      offlineRuleArguments("no-var", reportPath),
    );

    expect(result.exitCode).toBe(0);
    const report = await readCliReport(reportPath);
    expect(report.pluginCoverage).toEqual([
      { captured: 1, compared: 0, plugin: "eslint" },
    ]);
    expect(report.ruleResults).toEqual([
      {
        agreeCount: 0,
        findings: [],
        matchingOptionComparedCount: 0,
        oxlintRuleId: "no-var",
        skippedCount: 1,
        unsupportedOptionGroups: [],
        unsupportedScopeSkips: [
          {
            caseCount: 1,
            reason:
              "Oxlint did not confirm a plain-JavaScript sourceType with the same ESLint verdict",
            rule: "no-var",
            scope: "sourceType",
          },
        ],
      },
    ]);
  });

  it("skips mixed-case recognized extensions before staging while comparing valid siblings", async () => {
    const workspace = await createParityWorkspace(
      { "unicorn/no-empty-file": "error" },
      { onCleanup: onTestFinished },
    );
    await writeCachedUpstreamArchive(
      workspace,
      "unicorn",
      MIXED_CASE_FILENAME_ARCHIVE,
    );

    const reportPath = path.join(workspace, "mixed-case-filename.json");
    const result = await runParityProcess(
      workspace,
      offlineRuleArguments("unicorn/no-empty-file", reportPath),
    );

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("Unsupported-scope skips: 1");
    expect(result.stdout).toContain(
      "  UNSUPPORTED SCOPE: unicorn/no-empty-file [filename] 1 case - Oxlint directory selection ignores mixed-case fixture extensions",
    );
    const report = await readCliReport(reportPath);
    expect(report.pluginCoverage).toEqual([
      { captured: 2, compared: 1, plugin: "unicorn" },
    ]);
    expect(report.ruleResults).toEqual([
      {
        agreeCount: 1,
        findings: [],
        matchingOptionComparedCount: 1,
        oxlintRuleId: "unicorn/no-empty-file",
        skippedCount: 1,
        unsupportedOptionGroups: [],
        unsupportedScopeSkips: [
          {
            caseCount: 1,
            reason:
              "Oxlint directory selection ignores mixed-case fixture extensions",
            rule: "unicorn/no-empty-file",
            scope: "filename",
          },
        ],
      },
    ]);
  });

  it("reports a filename scope skip without failing when every case in a group has a mixed-case extension", async () => {
    const workspace = await createParityWorkspace(
      { "unicorn/no-empty-file": "error" },
      { onCleanup: onTestFinished },
    );
    await writeCachedUpstreamArchive(
      workspace,
      "unicorn",
      ALL_MIXED_CASE_FILENAME_ARCHIVE,
    );

    const reportPath = path.join(workspace, "all-mixed-case-filename.json");
    const result = await runParityProcess(
      workspace,
      offlineRuleArguments("unicorn/no-empty-file", reportPath),
    );

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("Unsupported-scope skips: 1");
    expect(result.stdout).toContain(
      "  UNSUPPORTED SCOPE: unicorn/no-empty-file [filename] 1 case - Oxlint directory selection ignores mixed-case fixture extensions",
    );
    const report = await readCliReport(reportPath);
    expect(report.pluginCoverage).toEqual([
      { captured: 1, compared: 0, plugin: "unicorn" },
    ]);
    expect(report.ruleResults).toEqual([
      {
        agreeCount: 0,
        findings: [],
        matchingOptionComparedCount: 0,
        oxlintRuleId: "unicorn/no-empty-file",
        skippedCount: 1,
        unsupportedOptionGroups: [],
        unsupportedScopeSkips: [
          {
            caseCount: 1,
            reason:
              "Oxlint directory selection ignores mixed-case fixture extensions",
            rule: "unicorn/no-empty-file",
            scope: "filename",
          },
        ],
      },
    ]);
  });
});
