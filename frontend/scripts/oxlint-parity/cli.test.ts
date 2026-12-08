import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it, onTestFinished, vi } from "vitest";

import { getAdapterById } from "./adapters.ts";
import { formatParityOutput, loadAcceptedDifferences } from "./comparator.ts";
import type { ParityRunOutput } from "./engine.ts";
import { runParityHarness } from "./engine.ts";
import { runEslintOnCase } from "./eslint-runner.ts";
import {
  loadEnabledNativeRules,
  parseEnabledNativeRules,
} from "./oxlint-config.ts";
import {
  createOxlintLauncher,
  createTemporaryDirectory,
  runInProcessParity,
} from "./parity-test-helpers.ts";
import { captureFromFiles } from "./recorder.ts";
import { loadSourcesConfig, prepareUpstreamSource } from "./sources.ts";

// Several tests run real capture workers and linters as child processes.
const PARITY_TEST_TIMEOUT_MS = 30_000;
vi.setConfig({ testTimeout: PARITY_TEST_TIMEOUT_MS });

const TAR_BINARY = existsSync("/usr/bin/tar") ? "/usr/bin/tar" : "/bin/tar";
const REACT_HOOKS_PIN = 11;
const EXPECTED_PAIR_COUNT = 2;
const ANCHOR_UPSTREAM_CASE_COUNT = 2;
const ANCHOR_FOCUSED_CASE_COUNT = 4;
const ANCHOR_TOTAL_COMPARED_COUNT =
  ANCHOR_UPSTREAM_CASE_COUNT + ANCHOR_FOCUSED_CASE_COUNT;
const NO_VAR_CONFIG = { "no-var": "error" };
const GLOBAL_RETURN_RULE_SOURCE =
  'const { RuleTester } = require("eslint"); new RuleTester({ languageOptions: { sourceType: "script", parserOptions: { ecmaFeatures: { globalReturn: true } } } }).run("no-implicit-globals", {}, { valid: ["var foo = 1;"], invalid: [{ code: "var foo = 1;", languageOptions: { parserOptions: { ecmaFeatures: { globalReturn: false } } }, errors: [{ message: "var" }] }] });';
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
const NESTED_TS_FIXTURE_FILES = ["b.test.ts", "a.test.ts", "helper.ts"];
const REACT_HOOKS_MAPPING_ENTRIES = [
  ["exhaustive-deps", "ESLintRuleExhaustiveDeps-test.js"],
  ["immutability", "ReactCompilerRuleTypescript-test.ts"],
  ["rules-of-hooks", "ESLintRulesOfHooks-test.js"],
] as const;

const requireRuleResult = (report: ParityRunOutput, ruleId: string) => {
  const result = report.ruleResults.find(
    (item) => item.oxlintRuleId === ruleId,
  );
  expect.assert(result != null);
  return result;
};

describe("oxlint-parity engine and configuration", () => {
  it("loads enabled comparable rules from .oxlintrc.json and omits native-only rules", () => {
    const rules = loadEnabledNativeRules();
    expect(rules.length).toBeGreaterThan(0);

    const jsxFilenameRule = rules.find(
      (rule) => rule.oxlintRuleId === "react/jsx-filename-extension",
    );
    expect(jsxFilenameRule).toBeUndefined();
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

  it("discovers nested-only TypeScript tests in sorted order, captures them in parity, and maps React Hooks rule files", async () => {
    const tsAdapter = getAdapterById("typescript-eslint");
    const reactHooksAdapter = getAdapterById("react-hooks");
    expect.assert(tsAdapter != null && reactHooksAdapter != null);

    const fixtureRoot = await createTemporaryDirectory(
      "oxlint-parity-adapters-",
      onTestFinished,
    );
    const nestedDirectory = path.join(
      fixtureRoot,
      "packages/eslint-plugin/tests/rules/no-explicit-any",
    );
    const reactHooksRoot = path.join(
      fixtureRoot,
      "packages/eslint-plugin-react-hooks/__tests__",
    );
    await Promise.all([
      mkdir(nestedDirectory, { recursive: true }),
      mkdir(reactHooksRoot, { recursive: true }),
    ]);
    await Promise.all([
      ...NESTED_TS_FIXTURE_FILES.map(async (name) =>
        writeFile(path.join(nestedDirectory, name), ""),
      ),
      ...REACT_HOOKS_MAPPING_ENTRIES.map(async ([, file]) =>
        writeFile(path.join(reactHooksRoot, file), ""),
      ),
    ]);
    expect(tsAdapter.findTestFiles(fixtureRoot, "no-explicit-any")).toEqual([
      path.join(nestedDirectory, "a.test.ts"),
      path.join(nestedDirectory, "b.test.ts"),
    ]);
    expect([
      ...REACT_HOOKS_MAPPING_ENTRIES.map(([rule]) =>
        reactHooksAdapter.findTestFiles(fixtureRoot, rule),
      ),
      reactHooksAdapter.findTestFiles(fixtureRoot, "unknown-rule"),
    ]).toEqual([
      ...REACT_HOOKS_MAPPING_ENTRIES.map(([, file]) => [
        path.join(reactHooksRoot, file),
      ]),
      [],
    ]);

    const report = await runInProcessParity({
      filesByPlugin: {
        "typescript-eslint": {
          "packages/eslint-plugin/tests/rules/no-explicit-any/nested.test.ts":
            'import { RuleTester } from "@typescript-eslint/rule-tester"; new RuleTester().run("no-explicit-any", {}, { valid: ["const x: number = 1;"], invalid: [{ code: "const x: any = 1;", errors: [{ messageId: "unexpectedAny" }] }] });',
        },
      },
      rules: { "typescript/no-explicit-any": "error" },
    });
    expect(report.evaluation.shouldFail).toBe(false);
    expect(report.pluginCoverage).toEqual([
      {
        captured: EXPECTED_PAIR_COUNT,
        compared: EXPECTED_PAIR_COUNT,
        plugin: "typescript-eslint",
        skipped: 0,
      },
    ]);
    expect(
      requireRuleResult(report, "typescript/no-explicit-any").findings,
    ).toEqual([]);
  });

  it("fails a full run with actual 0 when a pinned plugin has no enabled rules", async () => {
    const report = await runParityHarness({
      acceptedDifferences: loadAcceptedDifferences(),
      rules: [],
    });

    expect(report.evaluation.shouldFail).toBe(true);
    expect(report.evaluation.pinnedCountDrops).toContainEqual({
      actual: 0,
      expected: REACT_HOOKS_PIN,
      plugin: "react-hooks",
    });
    expect(formatParityOutput(report.evaluation)).toContain(
      `PINNED DROP: react-hooks captured 0 < pinned ${String(REACT_HOOKS_PIN)}`,
    );
  });

  it("compares four focused anchor cases with and without upstream files and reports zero-coverage rules", async () => {
    const anchorRule = loadEnabledNativeRules().find(
      (rule) => rule.oxlintRuleId === "jsx-a11y/anchor-has-content",
    );
    expect.assert(anchorRule != null);
    const anchorOptions = anchorRule.configuredOptions[0];
    expect.assert(anchorOptions != null);
    const anchorConfig = {
      "jsx-a11y/anchor-has-content": ["error", ...anchorOptions],
    };

    const withUpstream = await runInProcessParity({
      filesByPlugin: {
        "jsx-a11y-x": {
          "__tests__/src/rules/anchor-has-content.spec.js":
            'const { RuleTester } = require("eslint"); new RuleTester({ languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } } }).run("anchor-has-content", {}, { valid: ["<a>Text</a>;"], invalid: [{ code: "<a />;", errors: [{ message: "missing" }] }] });',
        },
      },
      rules: anchorConfig,
    });
    expect(withUpstream.pluginCoverage).toEqual([
      {
        captured: ANCHOR_UPSTREAM_CASE_COUNT,
        compared: ANCHOR_TOTAL_COMPARED_COUNT,
        plugin: "jsx-a11y-x",
        skipped: 0,
      },
    ]);
    const anchorResult = requireRuleResult(
      withUpstream,
      "jsx-a11y/anchor-has-content",
    );
    expect(anchorResult.matchingOptionComparedCount).toBe(
      ANCHOR_FOCUSED_CASE_COUNT,
    );
    expect(anchorResult.comparedCount).toBe(ANCHOR_TOTAL_COMPARED_COUNT);
    expect(anchorResult.findings).toEqual([]);
    expect(withUpstream.evaluation.zeroMatchingOptionCoverageRules).toEqual([]);

    const withoutUpstream = await runInProcessParity({ rules: anchorConfig });
    expect(withoutUpstream.pluginCoverage).toEqual([
      {
        captured: 0,
        compared: ANCHOR_FOCUSED_CASE_COUNT,
        plugin: "jsx-a11y-x",
        skipped: 0,
      },
    ]);
    expect(
      requireRuleResult(withoutUpstream, "jsx-a11y/anchor-has-content")
        .matchingOptionComparedCount,
    ).toBe(ANCHOR_FOCUSED_CASE_COUNT);

    const eqeqeqReport = await runInProcessParity({
      filesByPlugin: {
        eslint: {
          "tests/lib/rules/eqeqeq.js":
            'const { RuleTester } = require("eslint"); new RuleTester().run("eqeqeq", {}, { valid: [{ code: "a === b;", options: ["always"] }], invalid: [] });',
        },
      },
      rules: { eqeqeq: ["error", "smart"] },
    });
    expect(eqeqeqReport.evaluation.shouldFail).toBe(false);
    expect(eqeqeqReport.evaluation.zeroMatchingOptionCoverageRules).toEqual([
      "eqeqeq",
    ]);
    expect(formatParityOutput(eqeqeqReport.evaluation)).toContain(
      "Rules with zero matching-option coverage: 1",
    );
  });

  it("aborts and cleans up staging on a hard Oxlint runner error", async () => {
    const stagingRoot = await createTemporaryDirectory(
      "oxlint-parity-abort-staging-",
      onTestFinished,
    );
    const oxlintBin = await createOxlintLauncher(
      '#!/bin/sh\necho "fatal: simulated oxlint runner failure" >&2\nexit 2\n',
      onTestFinished,
    );

    const runPromise = runInProcessParity({
      filesByPlugin: {
        eslint: {
          "tests/lib/rules/no-var.js":
            'const { RuleTester } = require("eslint"); new RuleTester().run("no-var", {}, { valid: ["const ok = 1;"], invalid: [{ code: "var bad = 1;", errors: [{ message: "var" }] }] });',
        },
      },
      oxlintBin,
      rules: NO_VAR_CONFIG,
      stagingRoot,
    });

    await expect(runPromise).rejects.toThrow("no-var");
    await expect(runPromise).rejects.toThrow(
      "fatal: simulated oxlint runner failure",
    );
    expect(await readdir(stagingRoot)).toEqual([]);
  });

  it("replays a verified cached tarball through prepareUpstreamSource and cleans up private staging", async () => {
    const temporaryRoot = await createTemporaryDirectory(
      "oxlint-parity-smoke-",
      onTestFinished,
    );
    const buildDirectory = path.join(temporaryRoot, "build");
    const archiveRoot = path.join(buildDirectory, "eslint");
    const ruleFile = path.join(archiveRoot, "tests/lib/rules/no-var.js");
    await mkdir(path.dirname(ruleFile), { recursive: true });
    await writeFile(
      ruleFile,
      'const { RuleTester } = require("eslint"); new RuleTester().run("no-var", {}, { valid: ["const originalCase = 1;"], invalid: [] });',
      "utf-8",
    );
    const stagedTarballPath = path.join(buildDirectory, "eslint.tar.gz");
    execFileSync(TAR_BINARY, [
      "-czf",
      stagedTarballPath,
      "-C",
      buildDirectory,
      "eslint",
    ]);
    const bytes = await readFile(stagedTarballPath);
    const sha256 = createHash("sha256").update(bytes).digest("hex");

    const cacheRoot = path.join(temporaryRoot, "cache");
    const stagingRoot = path.join(temporaryRoot, "staging");
    await mkdir(path.join(cacheRoot, "tarballs"), { recursive: true });
    await mkdir(stagingRoot, { recursive: true });
    await writeFile(
      path.join(cacheRoot, "tarballs", `eslint-${sha256}.tar.gz`),
      bytes,
    );

    const report = await runParityHarness({
      acceptedDifferences: { entries: [], pinnedCounts: {} },
      prepareSource: async (entry) =>
        prepareUpstreamSource({ ...entry, sha256 }, true, {
          cacheRoot,
          stagingRoot,
        }),
      rules: parseEnabledNativeRules({ rules: NO_VAR_CONFIG }),
    });

    expect(report.evaluation.shouldFail).toBe(false);
    expect(report.pluginCoverage).toEqual([
      { captured: 1, compared: 1, plugin: "eslint", skipped: 0 },
    ]);
    const ruleResult = requireRuleResult(report, "no-var");
    expect(ruleResult.comparedCount).toBe(1);
    expect(ruleResult.findings).toEqual([]);
    expect(await readdir(stagingRoot)).toEqual([]);
  });

  it("keeps unsupported rule options as non-failing report entries", async () => {
    const report = await runInProcessParity({
      filesByPlugin: {
        eslint: {
          "tests/lib/rules/no-var.js":
            'const { RuleTester } = require("eslint"); new RuleTester().run("no-var", {}, { valid: [], invalid: [{ code: "var bad = 1;", options: [{ nonexistentParityOption: true }], errors: [{ message: "var" }] }] });',
        },
      },
      rules: NO_VAR_CONFIG,
    });

    expect(report.evaluation.shouldFail).toBe(false);
    expect(
      requireRuleResult(report, "no-var").unsupportedOptionGroups,
    ).toHaveLength(1);
  });

  it("compares same-code cases that differ only in globals or settings", async () => {
    const globalsReport = await runInProcessParity({
      filesByPlugin: {
        eslint: {
          "tests/lib/rules/no-implicit-globals.js":
            'const { RuleTester } = require("eslint"); new RuleTester({ languageOptions: { sourceType: "script" } }).run("no-implicit-globals", {}, { valid: [], invalid: [{ code: "foo = 1;", errors: [{ message: "leak" }] }, { code: "foo = 1;", languageOptions: { globals: { foo: "readonly" } }, errors: [{ message: "readonly" }] }] });',
        },
      },
      rules: { "no-implicit-globals": "error" },
    });
    expect(globalsReport.pluginCoverage).toEqual([
      {
        captured: EXPECTED_PAIR_COUNT,
        compared: EXPECTED_PAIR_COUNT,
        plugin: "eslint",
        skipped: 0,
      },
    ]);
    const globalsRule = requireRuleResult(globalsReport, "no-implicit-globals");
    expect(globalsRule.comparedCount).toBe(EXPECTED_PAIR_COUNT);
    expect(globalsRule.findings).toEqual([]);

    const settingsReport = await runInProcessParity({
      filesByPlugin: {
        "jsx-a11y-x": {
          "__tests__/src/rules/alt-text.spec.js":
            'const { RuleTester } = require("eslint"); new RuleTester({ languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } } }).run("alt-text", {}, { valid: [], invalid: [{ code: "<Picture />;", settings: { "jsx-a11y-x": { components: { Picture: "img" } } }, errors: [{ message: "alt" }] }, { code: "<Picture />;", settings: { "jsx-a11y-x": { components: { Picture: "img", Photo: "img" } } }, errors: [{ message: "alt" }] }] });',
        },
      },
      rules: { "jsx-a11y/alt-text": "error" },
    });
    expect(settingsReport.pluginCoverage).toEqual([
      {
        captured: EXPECTED_PAIR_COUNT,
        compared: EXPECTED_PAIR_COUNT,
        plugin: "jsx-a11y-x",
        skipped: 0,
      },
    ]);
    const settingsRule = requireRuleResult(settingsReport, "jsx-a11y/alt-text");
    expect(settingsRule.comparedCount).toBe(EXPECTED_PAIR_COUNT);
    expect(settingsRule.findings).toEqual([]);
  });

  it("preserves globalReturn: true in isolated ESLint, records an unsupported-scope skip in paired replay, and compares a globalReturn: false override", async () => {
    const directRoot = await createTemporaryDirectory(
      "oxlint-parity-global-return-",
      onTestFinished,
    );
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

    const report = await runInProcessParity({
      filesByPlugin: {
        eslint: {
          "tests/lib/rules/no-implicit-globals.js": GLOBAL_RETURN_RULE_SOURCE,
        },
      },
      rules: { "no-implicit-globals": "error" },
    });
    expect(report.evaluation.shouldFail).toBe(false);
    expect(report.pluginCoverage).toEqual([
      {
        captured: EXPECTED_PAIR_COUNT,
        compared: 1,
        plugin: "eslint",
        skipped: 1,
      },
    ]);
    const ruleResult = requireRuleResult(report, "no-implicit-globals");
    expect(ruleResult.comparedCount).toBe(1);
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
