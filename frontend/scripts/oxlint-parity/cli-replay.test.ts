import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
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
        { filename: "fixture.js", code: "async function run() { await 1; }", errors: [{ messageId: "await" }] },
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
const NO_REDECLARE_PARSER_EDITION_ARCHIVE = {
  "tests/lib/rules/no-redeclare.js": `
    const { RuleTester } = require("eslint");
    const tester = new RuleTester({ languageOptions: { sourceType: "script" } });
    tester.run("no-redeclare", {}, {
      valid: [],
      invalid: [
        { code: "var a = 1n; var a = 2n;", languageOptions: { ecmaVersion: 2018 }, errors: [{ messageId: "redeclared" }] },
        { code: "var a = 1n; var a = 2n;", languageOptions: { ecmaVersion: 2018, parserOptions: { ecmaVersion: 2020 } }, errors: [{ messageId: "redeclared" }] },
      ],
    });`,
};
const NO_REDECLARE_PARSER_ONLY_2018_ARCHIVE = {
  "tests/lib/rules/no-redeclare.js":
    'const { RuleTester } = require("eslint"); new RuleTester({ languageOptions: { sourceType: "script" } }).run("no-redeclare", {}, { valid: [], invalid: [{ code: "var a = 1n; var a = 2n;", languageOptions: { parserOptions: { ecmaVersion: 2018 } }, errors: [{ messageId: "redeclared" }] }] });',
};
const NO_REDECLARE_DEFAULT_CONFIG_ARCHIVE = {
  "tests/lib/rules/no-redeclare.js": `
    const { RuleTester } = require("eslint");
    RuleTester.setDefaultConfig({ languageOptions: { ecmaVersion: 2017 } });
    const tester = new RuleTester({ languageOptions: { sourceType: "script" } });
    RuleTester.resetDefaultConfig();
    tester.run("no-redeclare", {}, {
      valid: [
        { code: "var globalThis = foo", options: [{ builtinGlobals: true }] },
      ],
      invalid: [],
    });`,
};
const MAX_DEPTH_LOSSY_OPTIONS_ARCHIVE = {
  "tests/lib/rules/max-depth.js": `
    const { RuleTester } = require("eslint");
    const cyclic = {};
    cyclic.self = cyclic;
    new RuleTester().run("max-depth", {}, {
      valid: [
        { code: "if (a) { if (b) {} }", options: [Infinity] },
        { code: "if (a) {}", options: [cyclic] },
        { code: "if (a) {}", options: [1] },
      ],
      invalid: [],
    });`,
};
const STALE_NO_VAR = {
  caseHash: "old-no-var",
  reason: "Accepted no-var difference",
  rule: "no-var",
};
const STALE_NO_REDECLARE = {
  caseHash: "old-no-redeclare",
  reason: "Accepted no-redeclare difference",
  rule: "no-redeclare",
};
const STALE_DISABLED_CORE = {
  caseHash: "old-no-alert",
  reason: "Accepted difference for disabled core rule",
  rule: "no-alert",
};
const STALE_OTHER_PLUGIN = {
  caseHash: "old-await-thenable",
  reason: "Accepted difference for another plugin",
  rule: TYPED_MODULE_RULE,
};
const STALE_ENTRIES = [
  STALE_NO_VAR,
  STALE_NO_REDECLARE,
  STALE_DISABLED_CORE,
  STALE_OTHER_PLUGIN,
];
const STALE_ENTRY_SELECTIONS = [
  { args: ["--rule", "no-var"], label: "rule", stale: [STALE_NO_VAR] },
  {
    args: ["--plugin", "eslint"],
    label: "plugin",
    stale: [STALE_NO_VAR, STALE_NO_REDECLARE],
  },
  {
    args: ["--plugin", "eslint", "--rule", "no-redeclare"],
    label: "combined",
    stale: [STALE_NO_REDECLARE],
  },
  {
    args: ["--plugin", "typescript-eslint", "--rule", "no-var"],
    label: "empty",
    stale: [],
  },
  { args: [], label: "full", stale: STALE_ENTRIES },
];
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

  it("compares a language-2018 / parser-2020 BigInt case even when an unparseable language-2018 twin precedes it", async () => {
    const workspace = await createParityWorkspace(
      { "no-redeclare": "error" },
      { onCleanup: onTestFinished },
    );
    await writeCachedUpstreamArchive(
      workspace,
      "eslint",
      NO_REDECLARE_PARSER_EDITION_ARCHIVE,
    );

    const reportPath = path.join(workspace, "parser-edition.json");
    const result = await runParityProcess(
      workspace,
      offlineRuleArguments("no-redeclare", reportPath),
    );

    expect(result.exitCode).toBe(0);
    const report = await readCliReport(reportPath);
    expect(report.pluginCoverage).toEqual([
      { captured: 2, compared: 1, plugin: "eslint" },
    ]);
    expect(report.ruleResults[0]).toMatchObject({
      agreeCount: 1,
      findings: [],
      matchingOptionComparedCount: 1,
      skippedCount: 1,
      unsupportedScopeSkips: [
        {
          caseCount: 1,
          reason: "ESLint verdict differs from latest under ecmaVersion 2018",
          rule: "no-redeclare",
          scope: "ecmaVersion",
        },
      ],
    });
  });

  it("clears parserEcmaVersion on latest replay so a parser-2018 BigInt case reports one edition skip", async () => {
    const workspace = await createParityWorkspace(
      { "no-redeclare": "error" },
      { onCleanup: onTestFinished },
    );
    await writeCachedUpstreamArchive(
      workspace,
      "eslint",
      NO_REDECLARE_PARSER_ONLY_2018_ARCHIVE,
    );
    const reportPath = path.join(workspace, "parser-only-2018.json");
    const result = await runParityProcess(
      workspace,
      offlineRuleArguments("no-redeclare", reportPath),
    );
    expect(result.exitCode).toBe(0);
    const report = await readCliReport(reportPath);
    expect(report.pluginCoverage).toEqual([
      { captured: 1, compared: 0, plugin: "eslint" },
    ]);
    expect(report.ruleResults[0]).toMatchObject({
      agreeCount: 0,
      skippedCount: 1,
      unsupportedScopeSkips: [
        {
          caseCount: 1,
          reason:
            "ESLint verdict differs from latest under ecmaVersion latest (parser 2018)",
          rule: "no-redeclare",
          scope: "ecmaVersion",
        },
      ],
    });
  });

  it("reports an edition skip instead of a generic verdict mismatch when RuleTester inherits an ES2017 default", async () => {
    const workspace = await createParityWorkspace(
      { "no-redeclare": ["error", { builtinGlobals: true }] },
      { onCleanup: onTestFinished },
    );
    await writeCachedUpstreamArchive(
      workspace,
      "eslint",
      NO_REDECLARE_DEFAULT_CONFIG_ARCHIVE,
    );

    const reportPath = path.join(workspace, "default-config.json");
    const result = await runParityProcess(
      workspace,
      offlineRuleArguments("no-redeclare", reportPath),
    );

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("Unsupported-scope skips: 1");
    expect(result.stdout).toContain(
      "  UNSUPPORTED SCOPE: no-redeclare [ecmaVersion] 1 case - ESLint verdict differs from latest under ecmaVersion 2017",
    );
    const report = await readCliReport(reportPath);
    expect(report.ruleResults[0]).toMatchObject({
      agreeCount: 0,
      findings: [],
      skippedCount: 1,
      unsupportedScopeSkips: [
        {
          caseCount: 1,
          reason: "ESLint verdict differs from latest under ecmaVersion 2017",
          rule: "no-redeclare",
          scope: "ecmaVersion",
        },
      ],
    });
  });

  it("rejects lossy and unserializable options with a distinct CLI reason while comparing the finite control", async () => {
    const workspace = await createParityWorkspace(
      { "max-depth": ["error", 1] },
      { onCleanup: onTestFinished },
    );
    await writeCachedUpstreamArchive(
      workspace,
      "eslint",
      MAX_DEPTH_LOSSY_OPTIONS_ARCHIVE,
    );

    const reportPath = path.join(workspace, "lossy-options.json");
    const result = await runParityProcess(
      workspace,
      offlineRuleArguments("max-depth", reportPath),
    );

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("eslint | 1 | 1 | 0 | 2");
    expect(result.stdout).toContain("Unsupported-scope skips: 2");
    expect(result.stdout).toContain(
      "  UNSUPPORTED SCOPE: max-depth [unsupportedOptions] 2 cases - RuleTester case options cannot be represented losslessly in JSON",
    );
    const report = await readCliReport(reportPath);
    expect(report.pluginCoverage).toEqual([
      { captured: 1, compared: 1, plugin: "eslint" },
    ]);
    expect(report.ruleResults[0]).toMatchObject({
      agreeCount: 1,
      findings: [],
      matchingOptionComparedCount: 1,
      skippedCount: 0,
      unsupportedScopeSkips: [
        {
          caseCount: 2,
          reason:
            "RuleTester case options cannot be represented losslessly in JSON",
          rule: "max-depth",
          scope: "unsupportedOptions",
        },
      ],
    });
  });

  it.each(STALE_ENTRY_SELECTIONS)(
    "reports exactly the stale entries for the $label selection without failing",
    async ({ args, stale }) => {
      const workspace = await createParityWorkspace(
        { ...NO_VAR_CONFIG, "no-redeclare": "error" },
        { onCleanup: onTestFinished },
      );
      await writeCachedUpstreamArchive(
        workspace,
        "eslint",
        VALID_NO_VAR_ARCHIVE,
      );
      await writeFile(
        path.join(workspace, "scripts/oxlint-parity/accepted-differences.json"),
        JSON.stringify({ entries: STALE_ENTRIES, pinnedCounts: {} }),
      );

      const reportPath = path.join(workspace, "stale-entries.json");
      const result = await runParityProcess(workspace, [
        "--offline",
        ...args,
        "--json",
        reportPath,
      ]);

      expect(result.exitCode).toBe(0);
      expect(result.stdout).toContain(
        `Stale accepted-difference entries: ${String(stale.length)}`,
      );
      expect(
        result.stdout
          .split("\n")
          .filter((line) => line.includes("STALE ENTRY:")),
      ).toEqual(
        stale.map(
          ({ rule, caseHash, reason }) =>
            `  STALE ENTRY: ${rule} [${caseHash}] ${reason}`,
        ),
      );
      const report = await readCliReport(reportPath);
      expect(report.evaluation.staleEntries).toEqual(stale);
      expect(report.evaluation.shouldFail).toBe(false);
    },
  );

  it("compares type-aware diagnostics in .mts, .cts, and .js fixtures", async () => {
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
      { captured: 3, compared: 3, plugin: "typescript-eslint" },
    ]);
    expect(report.ruleResults).toEqual([
      {
        agreeCount: 3,
        findings: [],
        matchingOptionComparedCount: 3,
        oxlintRuleId: TYPED_MODULE_RULE,
        skippedCount: 0,
        unsupportedOptionGroups: [],
        unsupportedScopeSkips: [],
      },
    ]);
  });
});
