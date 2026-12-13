import { writeFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it, onTestFinished } from "vitest";

import { runEslintOnCase } from "./eslint-runner.ts";
import { createTemporaryDirectory } from "./parity-test-helpers.ts";
import { captureFromFiles } from "./recorder.ts";

const ES_2017 = 2017;
const ES_2018 = 2018;
const EXPECTED_LOSSY_FAILURE_COUNT = 9;
const DEFAULT_CONFIG_MODULE_FORMATS = [
  {
    extension: "mjs",
    importLine: 'import { RuleTester } from "eslint";',
    label: "ESM",
  },
  {
    extension: "cjs",
    importLine: 'const { RuleTester } = require("eslint");',
    label: "CJS",
  },
];
const EXPECTED_DEFAULT_CONFIG_RESULTS = [
  [
    "var a = 1;",
    ES_2017,
    true,
    "script",
    { c: "writable", d: "readonly" },
    { k: "d", s: "c" },
  ],
  [
    "var b = 1;",
    undefined,
    true,
    "script",
    { c: "writable", d: "readonly", x: "readonly" },
    { k: "d", s: "x" },
  ],
  [
    "var c = 1;",
    ES_2018,
    true,
    "script",
    { d: "readonly" },
    { k: "d", s: "d" },
  ],
  ["var d = 1;", undefined, undefined, "script", undefined, undefined],
];

const createFixtureDirectory = async () =>
  createTemporaryDirectory("oxlint-parity-normalizer-", onTestFinished);

describe("RuleTester capture normalization and defaults", () => {
  it("preserves HEAD fields and approval hashes for custom parser wrappers, parser null fallback, and __proto__ settings", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const testFile = path.join(fixtureDirectory, "control-hash.test.mjs");
    await writeFile(
      testFile,
      [
        'import { RuleTester } from "eslint";',
        'const wrapperParser = { meta: { name: "ts-parser-wrapper" }, parseForESLint: () => ({}) };',
        'new RuleTester({ languageOptions: { parser: wrapperParser }, settings: { base: "keep" } }).run("demo-rule", {}, {',
        '  valid: [{ code: "const x = 1;", settings: { enabled: true, ["__proto__"]: { toJSON() { return { foreign: true }; } } } }, { code: "const y = 1;", parser: null }],',
        "  invalid: [],",
        "});",
      ].join("\n"),
    );

    const captured = await captureFromFiles({
      adapter: "eslint",
      files: [{ filePath: testFile, ruleName: "demo-rule" }],
      sourceRoot: fixtureDirectory,
    });

    expect(captured.failures).toEqual([]);
    expect(captured.cases).toEqual([
      {
        caseHash: "0acc3fecf165674f",
        code: "const x = 1;",
        hasCustomParser: true,
        kind: "valid",
        options: [],
        rule: "demo-rule",
        settings: { base: "keep", enabled: true },
      },
      {
        caseHash: "844e5d9fa6103660",
        code: "const y = 1;",
        hasCustomParser: true,
        kind: "valid",
        options: [],
        rule: "demo-rule",
        settings: { base: "keep" },
      },
    ]);
  });

  it("rejects lossy, throwing, and hostile-proxy options without calling getters while keeping finite and shared-reference options", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const testFile = path.join(fixtureDirectory, "lossy-options.test.mjs");
    await writeFile(
      testFile,
      [
        'import { RuleTester } from "eslint";',
        "let getterCalls = 0;",
        "const extraPropArray = Object.assign([true], { enabled: true });",
        'const nonEnumToJson = Object.defineProperty({ ok: true }, "toJSON", {',
        "  enumerable: false,",
        "  value() { this.ok = false; return { ok: false }; },",
        "});",
        "const accessorOption = { get flag() { getterCalls += 1; return true; } };",
        "const cyclic = {}; cyclic.self = cyclic;",
        "const shared = { max: 1 };",
        "let readCount = 0;",
        'const throwsOnSecondRead = { get value() { readCount += 1; if (readCount > 1) throw new Error("second read boom"); return 1; } };',
        'const hostileProxy = new Proxy({}, { ownKeys() { throw new Error("proxy boom"); } });',
        'const throwingCaseOptions = { code: "if (i) {}", get options() { throw new Error("options getter boom"); } };',
        'new RuleTester().run("max-depth", {}, {',
        "  valid: [",
        '    { code: "if (a) {}", options: [-0] },',
        '    { code: "if (b) {}", options: [extraPropArray] },',
        '    { code: "if (c) {}", options: [nonEnumToJson] },',
        '    { code: "if (d) {}", options: [accessorOption] },',
        '    { code: "if (e) {}", options: [cyclic] },',
        '    { code: "if (g) { if (h) {} }", options: [Infinity] },',
        '    { code: "if (j) {}", options: [throwsOnSecondRead] },',
        '    { code: "if (k) {}", options: [hostileProxy] },',
        "    throwingCaseOptions,",
        '    { code: "if (f) {}", options: [1] },',
        '    { code: "if (shared) {}", options: [shared, shared] },',
        "  ],",
        "  invalid: [],",
        "});",
        'if (getterCalls !== 0) { throw new Error("getter was invoked"); }',
        'new RuleTester().run("max-depth", {}, { valid: [{ code: "getter-check;", options: [getterCalls] }], invalid: [] });',
      ].join("\n"),
    );

    const captured = await captureFromFiles({
      adapter: "eslint",
      files: [{ filePath: testFile, ruleName: "max-depth" }],
      sourceRoot: fixtureDirectory,
    });

    expect(captured.cases.map((item) => [item.code, item.options])).toEqual([
      ["if (f) {}", [1]],
      ["if (shared) {}", [{ max: 1 }, { max: 1 }]],
      ["getter-check;", [0]],
    ]);
    expect(captured.failures).toHaveLength(EXPECTED_LOSSY_FAILURE_COUNT);
    expect(
      captured.failures.map((item) => [
        item.filePath,
        item.kind,
        item.ruleName,
      ]),
    ).toEqual(
      Array.from({ length: EXPECTED_LOSSY_FAILURE_COUNT }, () => [
        testFile,
        "unsupported-options",
        "max-depth",
      ]),
    );
  });

  it.each([
    {
      label: "an own options getter without invoking it",
      testCase: '{ code: "x;", get options() { reads += 1; return [true]; } }',
      unsupported: true,
    },
    {
      label: "inherited options as absent",
      testCase:
        'Object.assign(Object.create({ options: [true] }), { code: "x;" })',
      unsupported: false,
    },
    {
      label: "own undefined options as unsupported",
      testCase: '{ code: "x;", options: undefined }',
      unsupported: true,
    },
    {
      label: "an options array proxy as unsupported without calling its trap",
      testCase:
        '{ code: "x;", options: new Proxy([true], { get(target, key) { reads += 1; return key === "0" ? false : Reflect.get(target, key); } }) }',
      unsupported: true,
    },
    {
      label: "a nested toJSON proxy as unsupported without calling its trap",
      testCase:
        '{ code: "x;", options: [{ nested: new Proxy({ ok: true }, { get(target, key) { reads += 1; return key === "toJSON" ? () => ({ ok: false }) : Reflect.get(target, key); } }) }] }',
      unsupported: true,
    },
  ])("handles $label", async ({ testCase, unsupported }) => {
    const fixtureDirectory = await createFixtureDirectory();
    const testFile = path.join(fixtureDirectory, "case-options.test.mjs");
    await writeFile(
      testFile,
      [
        'import { RuleTester } from "eslint";',
        "let reads = 0;",
        `new RuleTester().run("demo-rule", {}, { valid: [${testCase}, "y;"], invalid: [] });`,
        'if (reads !== 0) throw new Error("the options getter or proxy trap was called");',
        'new RuleTester().run("demo-rule", {}, { valid: [{ code: "reads-check;", options: [reads] }], invalid: [] });',
      ].join("\n"),
    );

    const captured = await captureFromFiles({
      adapter: "eslint",
      files: [{ filePath: testFile, ruleName: "demo-rule" }],
      sourceRoot: fixtureDirectory,
    });

    expect(captured.cases.map((item) => [item.code, item.options])).toEqual(
      unsupported
        ? [
            ["y;", []],
            ["reads-check;", [0]],
          ]
        : [
            ["x;", []],
            ["y;", []],
            ["reads-check;", [0]],
          ],
    );
  });

  it("rejects proxy-prototype options before toJSON lookup so the next accepted case sees zero trap calls", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const testFile = path.join(fixtureDirectory, "proxy-proto.test.mjs");
    await writeFile(
      testFile,
      `import { RuleTester } from "eslint";
let traps = 0;
const proxyProto = new Proxy({}, { has(t, k) { traps += 1; return Reflect.has(t, k); }, get(t, k, r) { traps += 1; return Reflect.get(t, k, r); } });
const tester = new RuleTester();
tester.run("demo-rule", {}, { valid: [{ code: "x;", options: [Object.create(proxyProto)] }, { code: "z;", options: [Object.setPrototypeOf([1], proxyProto)] }], invalid: [] });
tester.run("demo-rule", {}, { valid: [{ code: "y;", options: [traps] }], invalid: [] });`,
    );
    const captured = await captureFromFiles({
      adapter: "eslint",
      files: [{ filePath: testFile, ruleName: "demo-rule" }],
      sourceRoot: fixtureDirectory,
    });
    expect([
      captured.failures.map((item) => item.kind),
      captured.cases.map((item) => [item.code, item.options]),
    ]).toEqual([["unsupported-options", "unsupported-options"], [["y;", [0]]]]);
  });

  it("keeps earlier globals and settings on undefined, overrides with off/false/null, and deep-merges nested settings", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const testFile = path.join(fixtureDirectory, "nested-settings.test.mjs");
    await writeFile(
      testFile,
      [
        'import { RuleTester } from "eslint";',
        'RuleTester.setDefaultConfig({ languageOptions: { globals: { keep: "readonly", disable: "readonly", falsy: "readonly", nullable: "readonly" } }, settings: { nested: { fromDefault: true, keep: true, list: ["default"] } } });',
        'new RuleTester({ languageOptions: { globals: { keep: undefined } }, settings: { nested: { fromConstructor: true, list: ["constructor"] } } }).run("demo-rule", {}, {',
        '  valid: [{ code: "x;", languageOptions: { globals: { keep: undefined, disable: "off", falsy: false, nullable: null } }, settings: { nested: { fromCase: true, keep: undefined, list: ["case"] } } }],',
        "  invalid: [] });",
        "RuleTester.resetDefaultConfig();",
        'new RuleTester({ settings: { keep: "base", nested: { fromConstructor: true, intact: 1, list: ["a"] } } }).run("demo-rule", {}, {',
        '  valid: [{ code: "y;", settings: { keep: undefined, nested: { fromCase: true, intact: undefined, list: ["b"] } } }],',
        "  invalid: [] });",
      ].join("\n"),
    );

    const captured = await captureFromFiles({
      adapter: "eslint",
      files: [{ filePath: testFile, ruleName: "demo-rule" }],
      sourceRoot: fixtureDirectory,
    });

    expect(captured.failures).toEqual([]);
    expect(
      captured.cases.map((item) => [item.code, item.globals, item.settings]),
    ).toEqual([
      [
        "x;",
        { disable: "off", falsy: false, keep: "readonly", nullable: null },
        {
          nested: {
            fromCase: true,
            fromConstructor: true,
            fromDefault: true,
            keep: true,
            list: ["case"],
          },
        },
      ],
      [
        "y;",
        undefined,
        {
          keep: "base",
          nested: {
            fromCase: true,
            fromConstructor: true,
            intact: 1,
            list: ["b"],
          },
        },
      ],
    ]);
  });

  it.each(DEFAULT_CONFIG_MODULE_FORMATS)(
    "retains $label RuleTester default config at construction, resolves overrides in order, and clears after reset",
    async ({ extension, importLine }) => {
      const fixtureDirectory = await createFixtureDirectory();
      const testFile = path.join(fixtureDirectory, `defaults.${extension}`);
      await writeFile(
        testFile,
        [
          importLine,
          "RuleTester.setDefaultConfig({",
          '  languageOptions: { ecmaVersion: 2017, globals: { d: "readonly" }, parserOptions: { ecmaFeatures: { jsx: true } } },',
          '  settings: { k: "d", s: "d" },',
          "});",
          'const inherited = new RuleTester({ languageOptions: { sourceType: "script", globals: { c: "writable" } }, settings: { s: "c" } });',
          'const overridden = new RuleTester({ languageOptions: { ecmaVersion: 2018, sourceType: "script" } });',
          "RuleTester.resetDefaultConfig();",
          'const afterReset = new RuleTester({ languageOptions: { sourceType: "script" } });',
          'inherited.run("no-redeclare", {}, {',
          "  valid: [",
          '    { code: "var a = 1;" },',
          '    { code: "var b = 1;", languageOptions: { ecmaVersion: "latest", globals: { x: "readonly" } }, settings: { s: "x" } },',
          "  ],",
          "  invalid: [],",
          "});",
          'overridden.run("no-redeclare", {}, { valid: [{ code: "var c = 1;" }], invalid: [] });',
          'afterReset.run("no-redeclare", {}, { valid: [{ code: "var d = 1;" }], invalid: [] });',
        ].join("\n"),
      );

      const captured = await captureFromFiles({
        adapter: "eslint",
        files: [{ filePath: testFile, ruleName: "no-redeclare" }],
        sourceRoot: fixtureDirectory,
      });

      expect(captured.failures).toEqual([]);
      expect(
        captured.cases.map((item) => [
          item.code,
          item.ecmaVersion,
          item.jsx,
          item.sourceType,
          item.globals,
          item.settings,
        ]),
      ).toEqual(EXPECTED_DEFAULT_CONFIG_RESULTS);
    },
  );

  it("keeps RuleTester default config across files that import a shared setup helper", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const setupFile = path.join(fixtureDirectory, "setup.mjs");
    const firstTestFile = path.join(fixtureDirectory, "first.test.mjs");
    const missingTestFile = path.join(fixtureDirectory, "missing.test.mjs");
    const secondTestFile = path.join(fixtureDirectory, "second.test.mjs");
    await writeFile(
      setupFile,
      [
        'import { RuleTester } from "eslint";',
        "RuleTester.setDefaultConfig({ languageOptions: { ecmaVersion: 2017 } });",
      ].join("\n"),
    );
    await writeFile(
      firstTestFile,
      [
        'import "./setup.mjs";',
        'import { RuleTester } from "eslint";',
        'new RuleTester({ languageOptions: { sourceType: "script" } }).run("no-redeclare", {}, { valid: [{ code: "var first = 1;" }], invalid: [] });',
        'throw new Error("after first run");',
      ].join("\n"),
    );
    await writeFile(
      secondTestFile,
      'import "./setup.mjs";\nimport { RuleTester } from "eslint";\nnew RuleTester({ languageOptions: { sourceType: "script" } }).run("no-redeclare", {}, { valid: [{ code: "var second = 1;" }], invalid: [] });',
    );

    const captured = await captureFromFiles({
      adapter: "eslint",
      files: [
        { filePath: firstTestFile, ruleName: "no-redeclare" },
        { filePath: missingTestFile, ruleName: "no-redeclare" },
        { filePath: secondTestFile, ruleName: "no-redeclare" },
      ],
      sourceRoot: fixtureDirectory,
    });

    expect(captured.failures).toEqual([]);
    expect(captured.cases.map((item) => [item.code, item.ecmaVersion])).toEqual(
      [
        ["var first = 1;", ES_2017],
        ["var second = 1;", ES_2017],
      ],
    );
  });

  it("rejects non-object default configs and reflects default config updates in replay verdicts", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const testFile = path.join(fixtureDirectory, "default-reference.test.mjs");
    await writeFile(
      testFile,
      [
        'import { RuleTester } from "eslint";',
        "let threwOnNull = false;",
        "try { RuleTester.setDefaultConfig(null); } catch (error) { threwOnNull = error instanceof TypeError; }",
        'if (!threwOnNull) { throw new Error("expected TypeError on null"); }',
        "const shared = { languageOptions: { ecmaVersion: 2020 } };",
        "RuleTester.setDefaultConfig(shared);",
        "shared.languageOptions = { ecmaVersion: 2018 };",
        'const tester = new RuleTester({ languageOptions: { sourceType: "script" }, settings: { nested: { base: true } } });',
        "RuleTester.resetDefaultConfig();",
        'tester.run("no-redeclare", {}, { valid: [{ code: "var globalThis = foo", options: [{ builtinGlobals: true }], settings: { nested: { item: true } } }], invalid: [] });',
      ].join("\n"),
    );

    const captured = await captureFromFiles({
      adapter: "eslint",
      files: [{ filePath: testFile, ruleName: "no-redeclare" }],
      sourceRoot: fixtureDirectory,
    });

    expect(captured.failures).toEqual([]);
    const [capturedCase] = captured.cases;
    expect.assert(capturedCase != null);
    expect(capturedCase.ecmaVersion).toBe(ES_2018);
    expect(capturedCase.settings).toEqual({
      nested: { base: true, item: true },
    });
    expect(
      runEslintOnCase({
        eslintRuleId: "no-redeclare",
        testCase: capturedCase,
      }),
    ).toBe("clean");
  });

  it("honors a replaced RuleTester.getDefaultConfig accessor and isolates imported Vitest describe.each from globals", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const accessorFile = path.join(fixtureDirectory, "accessor.test.mjs");
    const isolationFile = path.join(fixtureDirectory, "isolation.test.mjs");
    await Promise.all([
      writeFile(
        accessorFile,
        'import { RuleTester } from "eslint"; const orig = RuleTester.getDefaultConfig; RuleTester.getDefaultConfig = () => ({ ...orig(), languageOptions: { sourceType: "script" } }); new RuleTester().run("demo-rule", {}, { valid: ["var x = 1;"], invalid: [] }); RuleTester.getDefaultConfig = orig;',
      ),
      writeFile(
        isolationFile,
        'import { RuleTester } from "eslint"; import { describe as vitestDescribe } from "vitest"; vitestDescribe.each = () => () => {}; describe.each(["from-global"])("suite %s", (label) => { new RuleTester().run("demo-rule", {}, { valid: ["const x = " + JSON.stringify(label) + ";"], invalid: [] }); });',
      ),
    ]);
    const captured = await captureFromFiles({
      adapter: "eslint",
      files: [
        { filePath: accessorFile, ruleName: "demo-rule" },
        { filePath: isolationFile, ruleName: "demo-rule" },
      ],
      sourceRoot: fixtureDirectory,
    });
    expect(captured.failures).toEqual([]);
    expect(captured.cases.map((item) => [item.code, item.sourceType])).toEqual([
      ["var x = 1;", "script"],
      ['const x = "from-global";', undefined],
    ]);
  });
});
