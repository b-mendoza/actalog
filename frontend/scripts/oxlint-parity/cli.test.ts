import { existsSync } from "node:fs";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it, onTestFinished, vi } from "vitest";

import { runParityCli } from "../oxlint-parity.ts";
import { getAdapterById } from "./adapters.ts";
import type { CliReport } from "./cli-test-workspace.ts";
import {
  createParityWorkspace,
  createRunTemporaryDirectory,
  offlineRuleArguments,
  readCliReport,
  runParityProcess,
  writeCachedUpstreamArchive,
  writeLegacyExtractedTree,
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
const NO_VAR_CONFIG = { "no-var": "error" };
const GLOBAL_RETURN_RULE_SOURCE =
  'const { RuleTester } = require("eslint"); new RuleTester({ languageOptions: { sourceType: "script", parserOptions: { ecmaFeatures: { globalReturn: true } } } }).run("no-implicit-globals", {}, { valid: ["var foo = 1;"], invalid: [{ code: "var foo = 1;", languageOptions: { parserOptions: { ecmaFeatures: { globalReturn: false } } }, errors: [{ message: "var" }] }] });';
const ORIGINAL_NO_VAR_ARCHIVE = {
  "tests/lib/rules/no-var.js":
    'const { RuleTester } = require("eslint"); new RuleTester().run("no-var", {}, { valid: ["const originalCase = 1;"], invalid: [] });',
};
const ALTERED_NO_VAR_TREE = {
  "tests/lib/rules/no-var.js":
    'const { RuleTester } = require("eslint"); new RuleTester().run("no-var", {}, { valid: ["const a = 1;", "const b = 2;"], invalid: [{ code: "var bad = 3;", errors: [{ message: "var" }] }] });',
};
const EXPECTED_SOURCE_IDS = [
  "eslint",
  "promise",
  "n",
  "vitest",
  "jsx-a11y-x",
  "unicorn",
  "typescript-eslint",
  "import-x",
  "react-hooks",
];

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

const createTemporaryDirectory = async (): Promise<string> =>
  createRunTemporaryDirectory((cleanup) => {
    onTestFinished(cleanup);
  });

const requireRuleResult = (report: CliReport, ruleId: string) => {
  const result = report.ruleResults.find(
    (item) => item.oxlintRuleId === ruleId,
  );
  expect.assert(result != null);
  return result;
};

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
    const webpackCase = {
      ...testCase,
      settings: { "import-x/resolver": "webpack" },
    };
    const nextResolverCase = {
      ...testCase,
      settings: { "import-x/resolver-next": [] },
    };
    expect(adapter.shouldSkipCase(webpackCase, "/upstream")).not.toBeNull();
    expect(
      adapter.shouldSkipCase(nextResolverCase, "/upstream"),
    ).not.toBeNull();
  });

  it("compares import order even when a fixture sets a resolver", () => {
    const adapter = getAdapterById("import-x");
    expect.assert(adapter?.shouldSkipCase != null);
    const orderCase = {
      caseHash: "import-order",
      code: `statement(); import "./module";`,
      hasCustomParser: false,
      kind: "invalid" as const,
      options: [],
      rule: "import/first",
      settings: { "import-x/resolver": "webpack" },
    };
    expect(adapter.shouldSkipCase(orderCase, "/upstream")).toBeNull();
  });

  it("loads pinned SHA-256 hashes for all upstream sources", () => {
    expect(loadSourcesConfig().map((entry) => entry.id)).toEqual(
      EXPECTED_SOURCE_IDS,
    );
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
    const workspace = await createTestWorkspace({});
    const reportPath = path.join(workspace, "plugin.json");
    const pluginArguments = [
      "--offline",
      "--plugin",
      "react-hooks",
      "--json",
      reportPath,
    ];
    const pluginRun = await runParityProcess(workspace, pluginArguments);
    expect(pluginRun.exitCode).toBe(1);
    expect(pluginRun.stdout).toContain(
      `PINNED DROP: react-hooks captured 0 < pinned ${String(REACT_HOOKS_PIN)}`,
    );
    const pluginReport = await readCliReport(reportPath);
    expect(pluginReport.evaluation.shouldFail).toBe(true);
    expect(pluginReport.evaluation.pinnedCountDrops).toEqual([
      { actual: 0, expected: REACT_HOOKS_PIN, plugin: "react-hooks" },
    ]);

    const fullRun = await runParityProcess(workspace, ["--offline"]);
    expect(fullRun.exitCode).toBe(1);
    expect(fullRun.stdout).toContain(
      `PINNED DROP: react-hooks captured 0 < pinned ${String(REACT_HOOKS_PIN)}`,
    );

    const ruleArguments = [
      "--offline",
      "--plugin",
      "react-hooks",
      "--rule",
      "__no-such-rule__",
    ];
    const ruleRun = await runParityProcess(workspace, ruleArguments);
    expect(ruleRun.exitCode).toBe(0);
  });

  it("compares four focused anchor cases under frontend config without increasing upstream captures and reports zero-coverage rules", async () => {
    const anchorRule = loadEnabledNativeRules().find(
      (rule) => rule.oxlintRuleId === "jsx-a11y/anchor-has-content",
    );
    expect.assert(anchorRule != null);
    const anchorOptions = anchorRule.configuredOptions[0];
    expect.assert(anchorOptions != null);

    const workspace = await createTestWorkspace({
      eqeqeq: ["error", "smart"],
      "jsx-a11y/anchor-has-content": ["error", ...anchorOptions],
    });
    await writeCachedUpstreamArchive(workspace, "jsx-a11y-x", {
      "__tests__/src/rules/anchor-has-content.spec.js":
        'const { RuleTester } = require("eslint"); new RuleTester({ languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } } }).run("anchor-has-content", {}, { valid: ["<a>Text</a>;"], invalid: [{ code: "<a />;", errors: [{ message: "missing" }] }] });',
    });
    await writeCachedUpstreamArchive(workspace, "eslint", {
      "tests/lib/rules/eqeqeq.js":
        'const { RuleTester } = require("eslint"); new RuleTester().run("eqeqeq", {}, { valid: [{ code: "a === b;", options: ["always"] }], invalid: [] });',
    });

    const anchorPath = path.join(workspace, "anchor.json");
    const anchorRun = await runParityProcess(
      workspace,
      offlineRuleArguments("jsx-a11y/anchor-has-content", anchorPath),
    );
    expect(anchorRun.exitCode).toBe(0);
    const anchorReport = await readCliReport(anchorPath);
    expect(anchorReport.pluginCoverage).toEqual([
      {
        captured: ANCHOR_UPSTREAM_CASE_COUNT,
        compared: ANCHOR_TOTAL_AGREE_COUNT,
        plugin: "jsx-a11y-x",
      },
    ]);
    const anchorResult = requireRuleResult(
      anchorReport,
      "jsx-a11y/anchor-has-content",
    );
    expect(anchorResult.matchingOptionComparedCount).toBe(
      ANCHOR_FOCUSED_CASE_COUNT,
    );
    expect(anchorResult.agreeCount).toBe(ANCHOR_TOTAL_AGREE_COUNT);
    expect(anchorResult.findings).toEqual([]);
    expect(anchorReport.evaluation.zeroMatchingOptionCoverageRules).toEqual([]);

    const eqeqeqPath = path.join(workspace, "eqeqeq.json");
    const eqeqeqRun = await runParityProcess(
      workspace,
      offlineRuleArguments("eqeqeq", eqeqeqPath),
    );
    expect(eqeqeqRun.exitCode).toBe(0);
    expect(eqeqeqRun.stdout).toContain("no matching-option comparisons");
    expect(eqeqeqRun.stdout).toContain(
      "Rules with zero matching-option coverage (1): eqeqeq",
    );
    const eqeqeqReport = await readCliReport(eqeqeqPath);
    expect(eqeqeqReport.evaluation.shouldFail).toBe(false);
    expect(eqeqeqReport.evaluation.zeroMatchingOptionCoverageRules).toEqual([
      "eqeqeq",
    ]);
  });

  it("aborts nonzero without writing JSON on a hard Oxlint runner error", async () => {
    const workspace = await createTestWorkspace(
      NO_VAR_CONFIG,
      '#!/bin/sh\necho "fatal: simulated oxlint runner failure" >&2\nexit 2\n',
    );
    await writeCachedUpstreamArchive(workspace, "eslint", {
      "tests/lib/rules/no-var.js":
        'const { RuleTester } = require("eslint"); new RuleTester().run("no-var", {}, { valid: ["const ok = 1;"], invalid: [{ code: "var bad = 1;", errors: [{ message: "var" }] }] });',
    });

    const temporaryDirectory = await createTemporaryDirectory();
    const reportPath = path.join(workspace, "aborted.json");
    const result = await runParityProcess(
      workspace,
      offlineRuleArguments("no-var", reportPath),
      { temporaryDirectory },
    );

    expect(result.exitCode).not.toBe(0);
    expect(`${result.stdout}\n${result.stderr}`).toContain("no-var");
    expect(`${result.stdout}\n${result.stderr}`).toContain(
      "fatal: simulated oxlint runner failure",
    );
    expect(existsSync(reportPath)).toBe(false);
    expect(await readdir(temporaryDirectory)).toEqual([]);
  });

  it("replays the verified archive instead of an altered old extracted tree whose marker matches", async () => {
    const workspace = await createTestWorkspace(NO_VAR_CONFIG);
    const archive = await writeCachedUpstreamArchive(
      workspace,
      "eslint",
      ORIGINAL_NO_VAR_ARCHIVE,
    );
    await writeLegacyExtractedTree(
      workspace,
      archive.sourceEntry,
      ALTERED_NO_VAR_TREE,
    );

    const temporaryDirectory = await createTemporaryDirectory();
    const reportPath = path.join(workspace, "verified-archive.json");
    const result = await runParityProcess(
      workspace,
      offlineRuleArguments("no-var", reportPath),
      { temporaryDirectory },
    );

    expect(result.exitCode).toBe(0);
    const report = await readCliReport(reportPath);
    expect(report.pluginCoverage).toEqual([
      { captured: 1, compared: 1, plugin: "eslint" },
    ]);
    const ruleResult = requireRuleResult(report, "no-var");
    expect(ruleResult.agreeCount).toBe(1);
    expect(ruleResult.findings).toEqual([]);
    expect(await readdir(temporaryDirectory)).toEqual([]);
  });

  it("aborts nonzero without writing JSON when offline mode has only an old extracted tree or a corrupt archive", async () => {
    const workspace = await createTestWorkspace(NO_VAR_CONFIG);
    const archive = await writeCachedUpstreamArchive(
      workspace,
      "eslint",
      ORIGINAL_NO_VAR_ARCHIVE,
    );
    await writeLegacyExtractedTree(
      workspace,
      archive.sourceEntry,
      ORIGINAL_NO_VAR_ARCHIVE,
    );
    await rm(archive.tarballPath);

    const temporaryDirectory = await createTemporaryDirectory();
    const missingPath = path.join(workspace, "missing.json");
    const missingRun = await runParityProcess(
      workspace,
      offlineRuleArguments("no-var", missingPath),
      { temporaryDirectory },
    );
    expect(missingRun.exitCode).not.toBe(0);
    expect(`${missingRun.stdout}\n${missingRun.stderr}`).toContain(
      "Missing verified cached tarball",
    );
    expect(existsSync(missingPath)).toBe(false);
    expect(await readdir(temporaryDirectory)).toEqual([]);

    await writeFile(archive.tarballPath, "corrupt archive bytes", "utf-8");
    const corruptPath = path.join(workspace, "corrupt.json");
    const corruptRun = await runParityProcess(
      workspace,
      offlineRuleArguments("no-var", corruptPath),
      { temporaryDirectory },
    );
    expect(corruptRun.exitCode).not.toBe(0);
    expect(`${corruptRun.stdout}\n${corruptRun.stderr}`).toContain(
      "Corrupt cached tarball",
    );
    expect(existsSync(corruptPath)).toBe(false);
    expect(await readdir(temporaryDirectory)).toEqual([]);
  });

  it("keeps unsupported rule options as non-failing report entries", async () => {
    const workspace = await createTestWorkspace(NO_VAR_CONFIG);
    await writeCachedUpstreamArchive(workspace, "eslint", {
      "tests/lib/rules/no-var.js":
        'const { RuleTester } = require("eslint"); new RuleTester().run("no-var", {}, { valid: [], invalid: [{ code: "var bad = 1;", options: [{ nonexistentParityOption: true }], errors: [{ message: "var" }] }] });',
    });

    const reportPath = path.join(workspace, "unsupported.json");
    const result = await runParityProcess(
      workspace,
      offlineRuleArguments("no-var", reportPath),
    );

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("Unsupported-option groups: 1");
    expect(existsSync(reportPath)).toBe(true);
    const report = await readCliReport(reportPath);
    expect(report.evaluation.shouldFail).toBe(false);
    expect(
      requireRuleResult(report, "no-var").unsupportedOptionGroups,
    ).toHaveLength(1);
  });

  it("compares same-code cases that differ only in globals or settings", async () => {
    const workspace = await createTestWorkspace({
      "jsx-a11y/alt-text": "error",
      "no-implicit-globals": "error",
    });
    await writeCachedUpstreamArchive(workspace, "eslint", {
      "tests/lib/rules/no-implicit-globals.js":
        'const { RuleTester } = require("eslint"); new RuleTester({ languageOptions: { sourceType: "script" } }).run("no-implicit-globals", {}, { valid: [], invalid: [{ code: "foo = 1;", errors: [{ message: "leak" }] }, { code: "foo = 1;", languageOptions: { globals: { foo: "readonly" } }, errors: [{ message: "readonly" }] }] });',
    });
    await writeCachedUpstreamArchive(workspace, "jsx-a11y-x", {
      "__tests__/src/rules/alt-text.spec.js":
        'const { RuleTester } = require("eslint"); new RuleTester({ languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } } }).run("alt-text", {}, { valid: [], invalid: [{ code: "<Picture />;", settings: { "jsx-a11y-x": { components: { Picture: "img" } } }, errors: [{ message: "alt" }] }, { code: "<Picture />;", settings: { "jsx-a11y-x": { components: { Picture: "img", Photo: "img" } } }, errors: [{ message: "alt" }] }] });',
    });

    const globalsPath = path.join(workspace, "globals.json");
    const globalsRun = await runParityProcess(
      workspace,
      offlineRuleArguments("no-implicit-globals", globalsPath),
    );
    expect(globalsRun.exitCode).toBe(0);
    const globalsReport = await readCliReport(globalsPath);
    expect(globalsReport.pluginCoverage).toEqual([
      {
        captured: EXPECTED_PAIR_COUNT,
        compared: EXPECTED_PAIR_COUNT,
        plugin: "eslint",
      },
    ]);
    const globalsRule = requireRuleResult(globalsReport, "no-implicit-globals");
    expect(globalsRule.agreeCount).toBe(EXPECTED_PAIR_COUNT);
    expect(globalsRule.findings).toEqual([]);

    const settingsPath = path.join(workspace, "settings.json");
    const settingsRun = await runParityProcess(
      workspace,
      offlineRuleArguments("jsx-a11y/alt-text", settingsPath),
    );
    expect(settingsRun.exitCode).toBe(0);
    const settingsReport = await readCliReport(settingsPath);
    expect(settingsReport.pluginCoverage).toEqual([
      {
        captured: EXPECTED_PAIR_COUNT,
        compared: EXPECTED_PAIR_COUNT,
        plugin: "jsx-a11y-x",
      },
    ]);
    const settingsRule = requireRuleResult(settingsReport, "jsx-a11y/alt-text");
    expect(settingsRule.agreeCount).toBe(EXPECTED_PAIR_COUNT);
    expect(settingsRule.findings).toEqual([]);
  });

  it("preserves globalReturn: true in isolated ESLint, reports an unsupported-scope skip in paired replay, and compares a globalReturn: false override", async () => {
    const workspace = await createTestWorkspace({
      "no-implicit-globals": "error",
    });
    await writeCachedUpstreamArchive(workspace, "eslint", {
      "tests/lib/rules/no-implicit-globals.js": GLOBAL_RETURN_RULE_SOURCE,
    });

    const directRoot = await createTemporaryDirectory();
    const directFile = path.join(
      directRoot,
      "tests/lib/rules/no-implicit-globals.js",
    );
    await mkdir(path.dirname(directFile), { recursive: true });
    await writeFile(directFile, GLOBAL_RETURN_RULE_SOURCE, "utf-8");

    const captured = await captureFromFiles({
      adapter: "eslint",
      files: [{ filePath: directFile, ruleName: "no-implicit-globals" }],
      sourceRoot: directRoot,
    });
    expect(captured.failures).toEqual([]);
    const validCase = captured.cases.find((item) => item.kind === "valid");
    expect.assert(validCase != null);
    expect(
      runEslintOnCase({
        eslintRuleId: "no-implicit-globals",
        testCase: validCase,
        typeAware: false,
      }),
    ).toEqual({ parseError: false, reported: false });

    const reportPath = path.join(workspace, "global-return.json");
    const result = await runParityProcess(
      workspace,
      offlineRuleArguments("no-implicit-globals", reportPath),
    );
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("Unsupported-scope skips: 1");
    expect(result.stdout).toContain("no-implicit-globals [globalReturn]");
    expect(result.stdout).toContain("Unsupported-option groups: 0");

    const report = await readCliReport(reportPath);
    expect(report.evaluation.shouldFail).toBe(false);
    expect(report.pluginCoverage).toEqual([
      { captured: EXPECTED_PAIR_COUNT, compared: 1, plugin: "eslint" },
    ]);
    const ruleResult = requireRuleResult(report, "no-implicit-globals");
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
