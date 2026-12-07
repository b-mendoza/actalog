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
