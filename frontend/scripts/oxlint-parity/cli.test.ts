import { existsSync } from "node:fs";
import path from "node:path";

import { describe, expect, it, onTestFinished, vi } from "vitest";

import { runParityCli } from "../oxlint-parity.ts";
import { getAdapterById } from "./adapters.ts";
import {
  createParityWorkspace,
  readCliReport,
  runParityProcess,
  writeCachedUpstreamRuleFile,
} from "./cli-test-workspace.ts";
import { runEslintOnCase } from "./eslint-runner.ts";
import { loadEnabledNativeRules } from "./oxlint-config.ts";
import { captureFromFiles } from "./recorder.ts";
import { loadSourcesConfig } from "./sources.ts";

// Several tests start the parity CLI and real linters as child processes.
const CLI_PROCESS_TIMEOUT_MS = 30_000;
vi.setConfig({ testTimeout: CLI_PROCESS_TIMEOUT_MS });

const REACT_HOOKS_PIN = 11;
const EXPECTED_PAIR_COUNT = 2;
const ANCHOR_UPSTREAM_CASE_COUNT = 2;
const ANCHOR_FOCUSED_CASE_COUNT = 4;
const ANCHOR_TOTAL_AGREE_COUNT =
  ANCHOR_UPSTREAM_CASE_COUNT + ANCHOR_FOCUSED_CASE_COUNT;

const createTestWorkspace = async (
  oxlintRules: Record<string, unknown>,
  oxlintLauncherScript?: string,
): Promise<string> =>
  createParityWorkspace(oxlintRules, {
    onCleanup: (cleanup) => {
      onTestFinished(cleanup);
    },
    ...(oxlintLauncherScript != null && { oxlintLauncherScript }),
  });

describe("oxlint-parity CLI and configuration", () => {
  it("loads enabled native rules from .oxlintrc.json and identifies native-only rules", () => {
    const rules = loadEnabledNativeRules();
    expect(rules.length).toBeGreaterThan(0);

    const jsxFilenameRule = rules.find(
      (rule) => rule.oxlintRuleId === "react/jsx-filename-extension",
    );
    expect.assert(jsxFilenameRule != null);
    expect(jsxFilenameRule.nativeOnly).toBe(true);
    expect(jsxFilenameRule.eslintRuleId).toBeNull();
  });

  it("does not compare import cases configured for a different resolver", () => {
    const adapter = getAdapterById("import-x");
    expect.assert(adapter?.shouldSkipCase != null);
    const testCase = {
      caseHash: "webpack-query-import",
      code: `import x from "./bar?x"; import y from "./bar?y";`,
      hasCustomParser: false,
      kind: "invalid" as const,
      options: [],
      rule: "import/no-duplicates",
    };

    expect(adapter.shouldSkipCase(testCase, "/upstream")).toBeNull();
    expect(
      adapter.shouldSkipCase(
        {
          ...testCase,
          settings: { "import-x/resolver": "webpack" },
        },
        "/upstream",
      ),
    ).not.toBeNull();
    expect(
      adapter.shouldSkipCase(
        {
          ...testCase,
          settings: { "import-x/resolver-next": [] },
        },
        "/upstream",
      ),
    ).not.toBeNull();
  });

  it("compares import order even when a fixture sets a resolver", () => {
    const adapter = getAdapterById("import-x");
    expect.assert(adapter?.shouldSkipCase != null);

    expect(
      adapter.shouldSkipCase(
        {
          caseHash: "import-order",
          code: `statement(); import "./module";`,
          hasCustomParser: false,
          kind: "invalid",
          options: [],
          rule: "import/first",
          settings: { "import-x/resolver": "webpack" },
        },
        "/upstream",
      ),
    ).toBeNull();
  });

  it("loads pinned SHA-256 hashes for all upstream sources", () => {
    const sources = loadSourcesConfig();
    expect(sources.map((entry) => entry.id)).toEqual([
      "eslint",
      "promise",
      "n",
      "vitest",
      "jsx-a11y-x",
      "unicorn",
      "typescript-eslint",
      "import-x",
      "react-hooks",
    ]);
  });

  it("exits cleanly when filtered to a non-matching rule in offline mode", async () => {
    const exitCode = await runParityCli([
      "--offline",
      "--rule",
      "__no-such-rule__",
    ]);
    expect(exitCode).toBe(0);
  });

  it("fails full and plugin-filtered CLI runs with actual 0 when a pinned plugin has no enabled rules", async () => {
    const workspaceDirectory = await createTestWorkspace({});
    const pluginReportPath = path.join(workspaceDirectory, "plugin.json");

    const pluginRun = await runParityProcess(workspaceDirectory, [
      "--offline",
      "--plugin",
      "react-hooks",
      "--json",
      pluginReportPath,
    ]);
    expect(pluginRun.exitCode).toBe(1);
    expect(pluginRun.stdout).toContain(
      `PINNED DROP: react-hooks captured 0 < pinned ${String(REACT_HOOKS_PIN)}`,
    );
    const pluginReport = await readCliReport(pluginReportPath);
    expect(pluginReport.evaluation.shouldFail).toBe(true);
    expect(pluginReport.evaluation.pinnedCountDrops).toEqual([
      { actual: 0, expected: REACT_HOOKS_PIN, plugin: "react-hooks" },
    ]);

    const fullRun = await runParityProcess(workspaceDirectory, ["--offline"]);
    expect(fullRun.exitCode).toBe(1);
    expect(fullRun.stdout).toContain(
      `PINNED DROP: react-hooks captured 0 < pinned ${String(REACT_HOOKS_PIN)}`,
    );

    const ruleFilteredRun = await runParityProcess(workspaceDirectory, [
      "--offline",
      "--plugin",
      "react-hooks",
      "--rule",
      "__no-such-rule__",
    ]);
    expect(ruleFilteredRun.exitCode).toBe(0);
  });

  it("compares four focused anchor cases under frontend config without increasing upstream captures and reports zero-coverage rules", async () => {
    const anchorRule = loadEnabledNativeRules().find(
      (rule) => rule.oxlintRuleId === "jsx-a11y/anchor-has-content",
    );
    expect.assert(anchorRule != null);
    const anchorOptions = anchorRule.configuredOptions[0];
    expect.assert(anchorOptions != null);

    const workspaceDirectory = await createTestWorkspace({
      eqeqeq: ["error", "smart"],
      "jsx-a11y/anchor-has-content": ["error", ...anchorOptions],
    });
    await writeCachedUpstreamRuleFile(workspaceDirectory, "jsx-a11y-x", [
      "__tests__/src/rules/anchor-has-content.spec.js",
      `const { RuleTester } = require("eslint");
new RuleTester({ languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } } }).run("anchor-has-content", {}, {
  valid: ["<a>Text</a>;"],
  invalid: [{ code: "<a />;", errors: [{ message: "missing" }] }],
});`,
    ]);
    await writeCachedUpstreamRuleFile(workspaceDirectory, "eslint", [
      "tests/lib/rules/eqeqeq.js",
      `const { RuleTester } = require("eslint");
new RuleTester().run("eqeqeq", {}, {
  valid: [{ code: "a === b;", options: ["always"] }],
  invalid: [],
});`,
    ]);

    const anchorReportPath = path.join(workspaceDirectory, "anchor.json");
    const anchorRun = await runParityProcess(workspaceDirectory, [
      "--offline",
      "--rule",
      "jsx-a11y/anchor-has-content",
      "--json",
      anchorReportPath,
    ]);
    expect(anchorRun.exitCode).toBe(0);
    const anchorReport = await readCliReport(anchorReportPath);
    expect(anchorReport.pluginCoverage).toEqual([
      {
        captured: ANCHOR_UPSTREAM_CASE_COUNT,
        compared: ANCHOR_TOTAL_AGREE_COUNT,
        plugin: "jsx-a11y-x",
      },
    ]);
    const anchorRuleResult = anchorReport.ruleResults.find(
      (result) => result.oxlintRuleId === "jsx-a11y/anchor-has-content",
    );
    expect.assert(anchorRuleResult != null);
    expect(anchorRuleResult.matchingOptionComparedCount).toBe(
      ANCHOR_FOCUSED_CASE_COUNT,
    );
    expect(anchorRuleResult.agreeCount).toBe(ANCHOR_TOTAL_AGREE_COUNT);
    expect(anchorRuleResult.findings).toEqual([]);
    expect(anchorReport.evaluation.zeroMatchingOptionCoverageRules).toEqual([]);

    const eqeqeqReportPath = path.join(workspaceDirectory, "eqeqeq.json");
    const eqeqeqRun = await runParityProcess(workspaceDirectory, [
      "--offline",
      "--rule",
      "eqeqeq",
      "--json",
      eqeqeqReportPath,
    ]);
    expect(eqeqeqRun.exitCode).toBe(0);
    expect(eqeqeqRun.stdout).toContain("no matching-option comparisons");
    expect(eqeqeqRun.stdout).toContain(
      "Rules with zero matching-option coverage (1): eqeqeq",
    );
    const eqeqeqReport = await readCliReport(eqeqeqReportPath);
    expect(eqeqeqReport.evaluation.shouldFail).toBe(false);
    expect(eqeqeqReport.evaluation.zeroMatchingOptionCoverageRules).toEqual([
      "eqeqeq",
    ]);
  });

  it("aborts nonzero without writing JSON on a hard Oxlint runner error", async () => {
    const workspaceDirectory = await createTestWorkspace(
      { "no-var": "error" },
      '#!/bin/sh\necho "fatal: simulated oxlint runner failure" >&2\nexit 2\n',
    );
    await writeCachedUpstreamRuleFile(workspaceDirectory, "eslint", [
      "tests/lib/rules/no-var.js",
      `const { RuleTester } = require("eslint");
new RuleTester().run("no-var", {}, {
  valid: ["const ok = 1;"],
  invalid: [{ code: "var bad = 1;", errors: [{ message: "var" }] }],
});`,
    ]);

    const reportPath = path.join(workspaceDirectory, "aborted.json");
    const result = await runParityProcess(workspaceDirectory, [
      "--offline",
      "--rule",
      "no-var",
      "--json",
      reportPath,
    ]);

    expect(result.exitCode).not.toBe(0);
    expect(`${result.stdout}\n${result.stderr}`).toContain("no-var");
    expect(`${result.stdout}\n${result.stderr}`).toContain(
      "fatal: simulated oxlint runner failure",
    );
    expect(existsSync(reportPath)).toBe(false);
  });

  it("keeps unsupported rule options as non-failing report entries", async () => {
    const workspaceDirectory = await createTestWorkspace({
      "no-var": "error",
    });
    await writeCachedUpstreamRuleFile(workspaceDirectory, "eslint", [
      "tests/lib/rules/no-var.js",
      `const { RuleTester } = require("eslint");
new RuleTester().run("no-var", {}, {
  valid: [],
  invalid: [{ code: "var bad = 1;", options: [{ nonexistentParityOption: true }], errors: [{ message: "var" }] }],
});`,
    ]);

    const reportPath = path.join(workspaceDirectory, "unsupported.json");
    const result = await runParityProcess(workspaceDirectory, [
      "--offline",
      "--rule",
      "no-var",
      "--json",
      reportPath,
    ]);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("Unsupported-option groups: 1");
    expect(existsSync(reportPath)).toBe(true);
    const report = await readCliReport(reportPath);
    expect(report.evaluation.shouldFail).toBe(false);
    const noVariableResult = report.ruleResults.find(
      (rule) => rule.oxlintRuleId === "no-var",
    );
    expect.assert(noVariableResult != null);
    expect(noVariableResult.unsupportedOptionGroups).toHaveLength(1);
  });

  it("compares same-code cases that differ only in globals or settings", async () => {
    const workspaceDirectory = await createTestWorkspace({
      "jsx-a11y/alt-text": "error",
      "no-implicit-globals": "error",
    });
    await writeCachedUpstreamRuleFile(workspaceDirectory, "eslint", [
      "tests/lib/rules/no-implicit-globals.js",
      `const { RuleTester } = require("eslint");
new RuleTester({ languageOptions: { sourceType: "script" } }).run("no-implicit-globals", {}, {
  valid: [],
  invalid: [
    { code: "foo = 1;", errors: [{ message: "leak" }] },
    { code: "foo = 1;", languageOptions: { globals: { foo: "readonly" } }, errors: [{ message: "readonly" }] },
  ],
});`,
    ]);
    await writeCachedUpstreamRuleFile(workspaceDirectory, "jsx-a11y-x", [
      "__tests__/src/rules/alt-text.spec.js",
      `const { RuleTester } = require("eslint");
new RuleTester({ languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } } }).run("alt-text", {}, {
  valid: [],
  invalid: [
    { code: "<Picture />;", settings: { "jsx-a11y-x": { components: { Picture: "img" } } }, errors: [{ message: "alt" }] },
    { code: "<Picture />;", settings: { "jsx-a11y-x": { components: { Picture: "img", Photo: "img" } } }, errors: [{ message: "alt" }] },
  ],
});`,
    ]);

    const globalsReportPath = path.join(workspaceDirectory, "globals.json");
    const globalsRun = await runParityProcess(workspaceDirectory, [
      "--offline",
      "--rule",
      "no-implicit-globals",
      "--json",
      globalsReportPath,
    ]);
    expect(globalsRun.exitCode).toBe(0);
    const globalsReport = await readCliReport(globalsReportPath);
    expect(globalsReport.pluginCoverage).toEqual([
      {
        captured: EXPECTED_PAIR_COUNT,
        compared: EXPECTED_PAIR_COUNT,
        plugin: "eslint",
      },
    ]);
    const globalsRule = globalsReport.ruleResults.find(
      (rule) => rule.oxlintRuleId === "no-implicit-globals",
    );
    expect.assert(globalsRule != null);
    expect(globalsRule.agreeCount).toBe(EXPECTED_PAIR_COUNT);
    expect(globalsRule.findings).toEqual([]);

    const settingsReportPath = path.join(workspaceDirectory, "settings.json");
    const settingsRun = await runParityProcess(workspaceDirectory, [
      "--offline",
      "--rule",
      "jsx-a11y/alt-text",
      "--json",
      settingsReportPath,
    ]);
    expect(settingsRun.exitCode).toBe(0);
    const settingsReport = await readCliReport(settingsReportPath);
    expect(settingsReport.pluginCoverage).toEqual([
      {
        captured: EXPECTED_PAIR_COUNT,
        compared: EXPECTED_PAIR_COUNT,
        plugin: "jsx-a11y-x",
      },
    ]);
    const settingsRule = settingsReport.ruleResults.find(
      (rule) => rule.oxlintRuleId === "jsx-a11y/alt-text",
    );
    expect.assert(settingsRule != null);
    expect(settingsRule.agreeCount).toBe(EXPECTED_PAIR_COUNT);
    expect(settingsRule.findings).toEqual([]);
  });

  it("preserves globalReturn: true in isolated ESLint, reports an unsupported-scope skip in paired replay, and compares a globalReturn: false override", async () => {
    const workspaceDirectory = await createTestWorkspace({
      "no-implicit-globals": "error",
    });
    const { filePath, sourceRoot } = await writeCachedUpstreamRuleFile(
      workspaceDirectory,
      "eslint",
      [
        "tests/lib/rules/no-implicit-globals.js",
        `const { RuleTester } = require("eslint");
new RuleTester({
  languageOptions: { sourceType: "script", parserOptions: { ecmaFeatures: { globalReturn: true } } },
}).run("no-implicit-globals", {}, {
  valid: ["var foo = 1;"],
  invalid: [
    {
      code: "var foo = 1;",
      languageOptions: { parserOptions: { ecmaFeatures: { globalReturn: false } } },
      errors: [{ message: "var" }],
    },
  ],
});`,
      ],
    );

    const captured = await captureFromFiles({
      adapter: "eslint",
      files: [{ filePath, ruleName: "no-implicit-globals" }],
      sourceRoot,
    });
    expect(captured.failures).toEqual([]);
    const validGlobalReturnCase = captured.cases.find(
      (item) => item.kind === "valid",
    );
    expect.assert(validGlobalReturnCase != null);
    expect(
      runEslintOnCase({
        eslintRuleId: "no-implicit-globals",
        testCase: validGlobalReturnCase,
        typeAware: false,
      }),
    ).toEqual({ parseError: false, reported: false });

    const reportPath = path.join(workspaceDirectory, "global-return.json");
    const result = await runParityProcess(workspaceDirectory, [
      "--offline",
      "--rule",
      "no-implicit-globals",
      "--json",
      reportPath,
    ]);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("Unsupported-scope skips: 1");
    expect(result.stdout).toContain("no-implicit-globals [globalReturn]");
    expect(result.stdout).toContain("Unsupported-option groups: 0");

    const report = await readCliReport(reportPath);
    expect(report.evaluation.shouldFail).toBe(false);
    expect(report.pluginCoverage).toEqual([
      { captured: EXPECTED_PAIR_COUNT, compared: 1, plugin: "eslint" },
    ]);
    const ruleResult = report.ruleResults.find(
      (rule) => rule.oxlintRuleId === "no-implicit-globals",
    );
    expect.assert(ruleResult != null);
    expect(ruleResult.agreeCount).toBe(1);
    expect(ruleResult.findings).toEqual([]);
    expect(ruleResult.unsupportedOptionGroups).toEqual([]);
    expect(ruleResult.unsupportedScopeSkips).toEqual([
      {
        caseCount: 1,
        reason: "Oxlint does not support ecmaFeatures.globalReturn",
        rule: "no-implicit-globals",
        scope: "globalReturn",
      },
    ]);
  });
});
