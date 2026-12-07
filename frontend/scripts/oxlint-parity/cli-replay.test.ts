import { existsSync } from "node:fs";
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

const VALID_NO_VAR_ARCHIVE = {
  "tests/lib/rules/no-var.js":
    'const { RuleTester } = require("eslint"); new RuleTester().run("no-var", {}, { valid: ["const ok = 1;"], invalid: [] });',
};
const NO_VAR_CONFIG = { "no-var": "error" };
const TYPED_MODULE_RULE = "typescript/await-thenable";
const TYPED_MODULE_CONFIG = { [TYPED_MODULE_RULE]: "error" };
const TYPED_MODULE_ARCHIVE = {
  "packages/eslint-plugin/tests/rules/await-thenable.test.ts": `
    import { RuleTester } from "@typescript-eslint/rule-tester";
    new RuleTester().run("await-thenable", {}, {
      valid: [],
      invalid: [
        { filename: "fixture.mts", code: 'export async function run() { await "not a promise"; }', errors: [{ messageId: "await" }] },
        { filename: "fixture.cts", code: "export async function run() { await 1; }", errors: [{ messageId: "await" }] },
      ],
    });`,
};
const NO_REDECLARE_ARCHIVE = {
  "tests/lib/rules/no-redeclare.js": `
    const { RuleTester } = require("eslint");
    const tester = new RuleTester({ languageOptions: { sourceType: "script" } });
    const options = [{ builtinGlobals: true }];
    tester.run("no-redeclare", {}, {
      valid: [
        { code: "var globalThis = foo", options, languageOptions: { ecmaVersion: 6 } },
        { code: "var globalThis = foo", options, languageOptions: { ecmaVersion: 2017 } },
        { code: "var control = foo", options, languageOptions: { ecmaVersion: "latest" } },
        { code: "var control = foo", options, languageOptions: { ecmaVersion: 6 } },
        { code: "var oldOnly = foo", options, languageOptions: { ecmaVersion: 6 } },
        { code: "var modernSyntax = 1n", options, languageOptions: { ecmaVersion: 2018 } },
      ],
      invalid: [],
    });`,
};
const FAILED_OXLINT_PROCESSES = [
  {
    command: "exit 2",
    detail: "exit code 2",
  },
  {
    command: "kill -TERM $$",
    detail: "SIGTERM",
  },
];

describe("oxlint-parity CLI replay", () => {
  it.each(FAILED_OXLINT_PROCESSES)(
    "aborts without a JSON report when Oxlint returns diagnostics followed by $detail",
    async ({ command, detail }) => {
      const workspace = await createParityWorkspace(NO_VAR_CONFIG, {
        onCleanup: onTestFinished,
        oxlintLauncherScript: `#!/bin/sh\necho '{"diagnostics":[]}'\necho 'fatal: simulated oxlint runner failure' >&2\n${command}\n`,
      });
      await writeCachedUpstreamArchive(
        workspace,
        "eslint",
        VALID_NO_VAR_ARCHIVE,
      );

      const reportPath = path.join(workspace, "aborted.json");
      const result = await runParityProcess(
        workspace,
        offlineRuleArguments("no-var", reportPath),
      );

      expect(result.exitCode).toBe(1);
      expect(result.stderr).toContain("Oxlint runner failed for no-var");
      expect(result.stderr).toContain(detail);
      expect(result.stderr).toContain("fatal: simulated oxlint runner failure");
      expect(existsSync(reportPath)).toBe(false);
    },
  );

  it("skips only cases whose verdict depends on the edition before deduplication", async () => {
    const workspace = await createParityWorkspace(
      { "no-redeclare": ["error", { builtinGlobals: true }] },
      { onCleanup: onTestFinished },
    );
    await writeCachedUpstreamArchive(workspace, "eslint", NO_REDECLARE_ARCHIVE);

    const reportPath = path.join(workspace, "ecma-versions.json");
    const result = await runParityProcess(
      workspace,
      offlineRuleArguments("no-redeclare", reportPath),
    );

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("Unsupported-scope skips: 3");
    expect(
      result.stdout
        .split("\n")
        .filter((line) => line.includes("UNSUPPORTED SCOPE:")),
    ).toEqual([
      "  UNSUPPORTED SCOPE: no-redeclare [ecmaVersion] 1 case - ESLint verdict differs from latest under ecmaVersion 2015",
      "  UNSUPPORTED SCOPE: no-redeclare [ecmaVersion] 1 case - ESLint verdict differs from latest under ecmaVersion 2017",
      "  UNSUPPORTED SCOPE: no-redeclare [ecmaVersion] 1 case - ESLint verdict differs from latest under ecmaVersion 2018",
    ]);
    const report = await readCliReport(reportPath);
    expect(report.pluginCoverage).toEqual([
      { captured: 6, compared: 2, plugin: "eslint" },
    ]);
    expect(report.ruleResults).toEqual([
      {
        agreeCount: 2,
        findings: [],
        matchingOptionComparedCount: 2,
        oxlintRuleId: "no-redeclare",
        skippedCount: 3,
        unsupportedOptionGroups: [],
        unsupportedScopeSkips: [
          {
            caseCount: 1,
            reason: "ESLint verdict differs from latest under ecmaVersion 2015",
            rule: "no-redeclare",
            scope: "ecmaVersion",
          },
          {
            caseCount: 1,
            reason: "ESLint verdict differs from latest under ecmaVersion 2017",
            rule: "no-redeclare",
            scope: "ecmaVersion",
          },
          {
            caseCount: 1,
            reason: "ESLint verdict differs from latest under ecmaVersion 2018",
            rule: "no-redeclare",
            scope: "ecmaVersion",
          },
        ],
      },
    ]);
  });

  it("compares type-aware diagnostics in both .mts and .cts fixtures", async () => {
    const workspace = await createParityWorkspace(TYPED_MODULE_CONFIG, {
      onCleanup: onTestFinished,
    });
    await writeCachedUpstreamArchive(
      workspace,
      "typescript-eslint",
      TYPED_MODULE_ARCHIVE,
    );

    const reportPath = path.join(workspace, "module-extensions.json");
    const result = await runParityProcess(
      workspace,
      offlineRuleArguments(TYPED_MODULE_RULE, reportPath),
    );

    expect(result.exitCode).toBe(0);
    const report = await readCliReport(reportPath);
    expect(report.pluginCoverage).toEqual([
      { captured: 2, compared: 2, plugin: "typescript-eslint" },
    ]);
    expect(report.ruleResults).toEqual([
      {
        agreeCount: 2,
        findings: [],
        matchingOptionComparedCount: 2,
        oxlintRuleId: TYPED_MODULE_RULE,
        skippedCount: 0,
        unsupportedOptionGroups: [],
        unsupportedScopeSkips: [],
      },
    ]);
  });
});
