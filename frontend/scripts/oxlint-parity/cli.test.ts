import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it, onTestFinished, vi } from "vitest";

import { getAdapterById, shouldSkipImportCase } from "./adapters.ts";
import { loadAcceptedDifferences } from "./comparator.ts";
import { runParityHarness } from "./engine.ts";
import { runEslintOnCase } from "./eslint-runner.ts";
import {
  loadEnabledNativeRules,
  parseEnabledNativeRules,
} from "./oxlint-config.ts";
import {
  clean,
  createOxlintLauncher,
  createTemporaryDirectory,
  observeReplay,
  runInProcessParity,
} from "./parity-test-helpers.ts";
import { captureFromFiles } from "./recorder.ts";
import { loadSourcesConfig, prepareUpstreamSource } from "./sources.ts";
import type { CapturedCase } from "./types.ts";

// Several tests run real capture workers and linters as child processes.
const PARITY_TEST_TIMEOUT_MS = 30_000;
vi.setConfig({ testTimeout: PARITY_TEST_TIMEOUT_MS });

const TAR_BINARY = existsSync("/usr/bin/tar") ? "/usr/bin/tar" : "/bin/tar";
const STRING_COLLATOR = new Intl.Collator("en");
const REACT_HOOKS_PIN = 11;
const PAIR_COUNT = 2;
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
const EXPECTED_FOCUSED_HASHES = [
  "e20eb90c3c0d0a60",
  "c6ed76fdce3ec061",
  "efe400aed4faff7a",
  "3b979e9b03c1b234",
];

const sortStrings = (values: readonly string[]) =>
  values.toSorted((left, right) => STRING_COLLATOR.compare(left, right));
const fieldOf =
  <TKey extends keyof CapturedCase>(key: TKey) =>
  (cases: readonly CapturedCase[]) =>
    cases.map((item) => item[key]);
const globalReturnOf = (cases: readonly CapturedCase[]) =>
  cases.map(({ globalReturn, kind }) => [kind, globalReturn]);

describe("oxlint-parity engine and configuration", () => {
  it("loads enabled comparable rules from .oxlintrc.json and omits native-only rules", () => {
    const rules = loadEnabledNativeRules();
    expect(rules.length).toBeGreaterThan(0);
    expect(
      rules.find(
        (rule) => rule.oxlintRuleId === "react/jsx-filename-extension",
      ),
    ).toBeUndefined();
  });

  it("does not compare import cases configured for a different resolver", () => {
    const base = {
      caseHash: "webpack-query-import",
      code: `import x from "./bar?x"; import y from "./bar?y";`,
      hasCustomParser: false,
      kind: "invalid" as const,
      options: [],
      rule: "import/no-duplicates",
    };
    const webpack = { ...base, settings: { "import-x/resolver": "webpack" } };
    const next = { ...base, settings: { "import-x/resolver-next": [] } };
    expect([
      shouldSkipImportCase(base),
      shouldSkipImportCase(webpack),
      shouldSkipImportCase(next),
    ]).toEqual([false, true, true]);
  });

  it("compares import order even when a fixture sets a resolver", () => {
    expect(
      shouldSkipImportCase({
        caseHash: "import-order",
        code: `statement(); import "./module";`,
        hasCustomParser: false,
        kind: "invalid",
        options: [],
        rule: "import/first",
        settings: { "import-x/resolver": "webpack" },
      }),
    ).toBe(false);
  });

  it("loads pinned SHA-256 hashes for all upstream sources", () => {
    expect(loadSourcesConfig().map((entry) => entry.id)).toEqual(
      EXPECTED_SOURCE_IDS,
    );
  });

  it("discovers nested-only TypeScript tests in sorted order, compares them in parity, and maps React Hooks rule files", async () => {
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
    await mkdir(nestedDirectory, { recursive: true });
    await mkdir(reactHooksRoot, { recursive: true });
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

    const read = observeReplay();
    const report = await runInProcessParity({
      filesByPlugin: {
        "typescript-eslint": {
          "packages/eslint-plugin/tests/rules/no-explicit-any/nested.test.ts":
            'import { RuleTester } from "@typescript-eslint/rule-tester"; new RuleTester().run("no-explicit-any", {}, { valid: ["const x: number = 1;"], invalid: [{ code: "const x: any = 1;", errors: [{ messageId: "unexpectedAny" }] }] });',
        },
      },
      rules: { "typescript/no-explicit-any": "error" },
    });

    const observed = read();
    expect(report).toEqual(clean(0));
    expect(observed.raw).toHaveLength(PAIR_COUNT);
    expect(observed.compared.map(({ code, rule }) => [rule, code])).toEqual([
      ["typescript/no-explicit-any", "const x: number = 1;"],
      ["typescript/no-explicit-any", "const x: any = 1;"],
    ]);
  });

  it("fails a full run with actual 0 when a pinned plugin has no enabled rules", async () => {
    const report = await runParityHarness({
      acceptedDifferences: loadAcceptedDifferences(),
      rules: [],
    });

    expect(report.shouldFail).toBe(true);
    expect(report.text.split("\n")).toContain(
      `PINNED DROP: react-hooks captured 0 < pinned ${String(REACT_HOOKS_PIN)}`,
    );
  });

  it("compares four focused anchor cases with upstream and reports zero-coverage rules in a combined run", async () => {
    const anchorRule = loadEnabledNativeRules().find(
      (rule) => rule.oxlintRuleId === "jsx-a11y/anchor-has-content",
    );
    expect.assert(anchorRule != null);
    const anchorOptions = anchorRule.configuredOptions.values().next().value;
    expect.assert(anchorOptions != null);
    const anchorConfig = {
      "jsx-a11y/anchor-has-content": ["error", ...anchorOptions],
    };

    const read = observeReplay();
    const withUpstream = await runInProcessParity({
      filesByPlugin: {
        "jsx-a11y-x": {
          "__tests__/src/rules/anchor-has-content.spec.js":
            'const { RuleTester } = require("eslint"); new RuleTester({ languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } } }).run("anchor-has-content", {}, { valid: ["<a>Text</a>;"], invalid: [{ code: "<a />;", errors: [{ message: "missing" }] }] });',
        },
      },
      rules: anchorConfig,
    });
    const upstream = read();
    expect(withUpstream).toEqual(clean(0));
    expect(upstream.raw).toHaveLength(PAIR_COUNT);
    expect(upstream.groups.map(fieldOf("code"))).toEqual([
      ["<a>Text</a>;", "<a />;"],
      [
        "<Link />",
        "<Link>Content</Link>",
        "<NavLink />",
        "<NavLink>Content</NavLink>",
      ],
    ]);
    expect(fieldOf("kind")(upstream.groups[1] ?? [])).toEqual([
      "invalid",
      "valid",
      "invalid",
      "valid",
    ]);
    expect(fieldOf("caseHash")(upstream.groups[1] ?? [])).toEqual(
      EXPECTED_FOCUSED_HASHES,
    );
    expect(sortStrings(fieldOf("caseHash")(upstream.compared))).toEqual(
      sortStrings([
        ...fieldOf("caseHash")(upstream.raw),
        ...EXPECTED_FOCUSED_HASHES,
      ]),
    );

    const combinedRules = {
      ...anchorConfig,
      eqeqeq: ["error", "smart"],
      "react/purity": "error",
    };
    expect(
      parseEnabledNativeRules({ rules: combinedRules }).map(
        (rule) => rule.oxlintRuleId,
      ),
    ).toEqual(["eqeqeq", "jsx-a11y/anchor-has-content", "react/purity"]);

    const combinedReport = await runInProcessParity({
      filesByPlugin: {
        eslint: {
          "tests/lib/rules/eqeqeq.js":
            'const { RuleTester } = require("eslint"); new RuleTester().run("eqeqeq", {}, { valid: [{ code: "a === b;", options: ["always"] }], invalid: [] });',
        },
      },
      rules: combinedRules,
    });
    const combined = read();
    expect(combinedReport).toEqual(clean(PAIR_COUNT));
    expect(
      combined.raw.map(({ code, options, rule }) => ({ code, options, rule })),
    ).toEqual([{ code: "a === b;", options: ["always"], rule: "eqeqeq" }]);
    expect(combined.groups.map(fieldOf("caseHash"))).toEqual([
      ["5a1aeb3c6516de03"],
      EXPECTED_FOCUSED_HASHES,
    ]);
    expect(fieldOf("caseHash")(combined.compared)).toEqual([
      "5a1aeb3c6516de03",
      ...EXPECTED_FOCUSED_HASHES,
    ]);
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
    const ruleFile = path.join(
      buildDirectory,
      "eslint/tests/lib/rules/no-var.js",
    );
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

    const read = observeReplay();
    const report = await runParityHarness({
      acceptedDifferences: { entries: [], pinnedCounts: { eslint: 1 } },
      prepareSource: async (entry) =>
        prepareUpstreamSource({ ...entry, sha256 }, true, {
          cacheRoot,
          stagingRoot,
        }),
      rules: parseEnabledNativeRules({ rules: NO_VAR_CONFIG }),
    });

    const observed = read();
    expect(report).toEqual(clean(0));
    expect(observed.raw).toHaveLength(1);
    expect(fieldOf("code")(observed.compared)).toEqual([
      "const originalCase = 1;",
    ]);
    expect(await readdir(stagingRoot)).toEqual([]);
  });

  it("keeps unsupported rule options as non-failing uncovered runs", async () => {
    const read = observeReplay();
    const report = await runInProcessParity({
      filesByPlugin: {
        eslint: {
          "tests/lib/rules/no-var.js":
            'const { RuleTester } = require("eslint"); new RuleTester().run("no-var", {}, { valid: [], invalid: [{ code: "var bad = 1;", options: [{ nonexistentParityOption: true }], errors: [{ message: "var" }] }] });',
        },
      },
      rules: NO_VAR_CONFIG,
    });

    const observed = read();
    expect(report).toEqual(clean(1));
    expect(observed.groups.map(fieldOf("options"))).toEqual([
      [[{ nonexistentParityOption: true }]],
    ]);
    expect(observed.outcomes).toEqual([null]);
    expect(observed.compared).toEqual([]);
  });

  it("compares same-code cases that differ only in globals or settings", async () => {
    const read = observeReplay();
    const globalsReport = await runInProcessParity({
      filesByPlugin: {
        eslint: {
          "tests/lib/rules/no-implicit-globals.js":
            'const { RuleTester } = require("eslint"); new RuleTester({ languageOptions: { sourceType: "script" } }).run("no-implicit-globals", {}, { valid: [], invalid: [{ code: "foo = 1;", errors: [{ message: "leak" }] }, { code: "foo = 1;", languageOptions: { globals: { foo: "readonly" } }, errors: [{ message: "readonly" }] }] });',
        },
      },
      rules: { "no-implicit-globals": "error" },
    });
    const globalsObserved = read();
    expect(globalsReport).toEqual(clean(0));
    expect(globalsObserved.raw).toHaveLength(PAIR_COUNT);
    expect(globalsObserved.groups.map(fieldOf("globals"))).toEqual([
      [undefined],
      [{ foo: "readonly" }],
    ]);
    expect(sortStrings(fieldOf("caseHash")(globalsObserved.compared))).toEqual([
      "273bde2d6f84441b",
      "485122a5ac318afc",
    ]);

    const settingsReport = await runInProcessParity({
      filesByPlugin: {
        "jsx-a11y-x": {
          "__tests__/src/rules/alt-text.spec.js":
            'const { RuleTester } = require("eslint"); new RuleTester({ languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } } }).run("alt-text", {}, { valid: [], invalid: [{ code: "<Picture />;", settings: { "jsx-a11y-x": { components: { Picture: "img" } } }, errors: [{ message: "alt" }] }, { code: "<Picture />;", settings: { "jsx-a11y-x": { components: { Picture: "img", Photo: "img" } } }, errors: [{ message: "alt" }] }] });',
        },
      },
      rules: { "jsx-a11y/alt-text": "error" },
    });
    const settingsObserved = read();
    expect(settingsReport).toEqual(clean(0));
    expect(settingsObserved.raw).toHaveLength(PAIR_COUNT);
    expect(settingsObserved.groups.map(fieldOf("settings"))).toEqual([
      [{ "jsx-a11y-x": { components: { Picture: "img" } } }],
      [{ "jsx-a11y-x": { components: { Photo: "img", Picture: "img" } } }],
    ]);
    expect(sortStrings(fieldOf("caseHash")(settingsObserved.compared))).toEqual(
      ["9b613666bbd29ecb", "c1f99fdb9f56b00b"],
    );
  });

  it("preserves globalReturn: true in isolated ESLint, excludes it from paired replay, and compares a globalReturn: false override", async () => {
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
    expect(globalReturnOf(captured)).toEqual([
      ["valid", true],
      ["invalid", false],
    ]);
    const [validCase] = captured;
    expect.assert(validCase != null);
    expect(
      runEslintOnCase({
        eslintRuleId: "no-implicit-globals",
        testCase: validCase,
      }),
    ).toBe("clean");

    const read = observeReplay();
    const report = await runInProcessParity({
      filesByPlugin: {
        eslint: {
          "tests/lib/rules/no-implicit-globals.js": GLOBAL_RETURN_RULE_SOURCE,
        },
      },
      rules: { "no-implicit-globals": "error" },
    });

    const observed = read();
    expect(report).toEqual(clean(0));
    expect(observed.raw).toHaveLength(PAIR_COUNT);
    expect(observed.groups.map((group) => globalReturnOf(group))).toEqual([
      [["invalid", false]],
    ]);
    expect(globalReturnOf(observed.compared)).toEqual([["invalid", false]]);
  });
});
