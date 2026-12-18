import { writeFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it, onTestFinished } from "vitest";

import { runEslintOnCase } from "./eslint-runner.ts";
import { createTemporaryDirectory } from "./parity-test-helpers.ts";
import { captureFromFiles } from "./recorder.ts";

const ES_2017 = 2017;
const ES_2018 = 2018;
const DEFAULT_GLOBALS = {
  d: "readonly",
  disable: "readonly",
  falsy: "readonly",
  keep: "readonly",
  nullable: "readonly",
};
const DEFAULT_SETTINGS = {
  k: "d",
  nested: { fromDefault: true, keep: true, list: ["default"] },
  s: "d",
};

const createFixtureDirectory = async () =>
  createTemporaryDirectory("oxlint-parity-normalizer-", onTestFinished);

describe("RuleTester capture normalization and defaults", () => {
  it("keeps wrapper parsers on null fallback and rejects a settings prototype", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const testFile = path.join(fixtureDirectory, "wrapper-and-proto.test.mjs");
    await writeFile(
      testFile,
      [
        'import { RuleTester } from "eslint";',
        'const wrapperParser = { meta: { name: "ts-parser-wrapper" }, parseForESLint: () => ({}) };',
        'new RuleTester({ languageOptions: { parser: wrapperParser }, settings: { base: "keep" } }).run("demo-rule", {}, {',
        '  valid: [{ code: "const x = 1;", settings: { enabled: true, ["__proto__"]: { toJSON() { return { foreign: true }; } } } }, { code: "const y = 1;", parser: null }],',
        "  invalid: [],",
        "});",
        'new RuleTester().run("demo-rule", {}, { valid: [{ code: "const z = 1;", languageOptions: { parser: { parseForESLint: () => ({}) } } }], invalid: [] });',
      ].join("\n"),
    );

    const captured = await captureFromFiles({
      adapter: "eslint",
      files: [{ filePath: testFile, ruleName: "demo-rule" }],
      sourceRoot: fixtureDirectory,
    });

    expect(
      captured.map((item) => [item.code, item.hasCustomParser, item.settings]),
    ).toEqual([
      ["const x = 1;", true, { base: "keep", enabled: true }],
      ["const y = 1;", true, { base: "keep" }],
      ["const z = 1;", true, undefined],
    ]);
  });

  it("captures only lossless options without reading accessors", async () => {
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
        'new RuleTester().run("max-depth", {}, {',
        "  valid: [",
        '    { code: "if (a) {}", options: [-0] },',
        '    { code: "if (b) {}", options: [extraPropArray] },',
        '    { code: "if (c) {}", options: [nonEnumToJson] },',
        '    { code: "if (d) {}", options: [accessorOption] },',
        '    { code: "if (e) {}", options: [cyclic] },',
        '    { code: "if (g) { if (h) {} }", options: [Infinity] },',
        '    { code: "if (f) {}", options: [1] },',
        '    { code: "if (shared) {}", options: [shared, shared] },',
        "  ],",
        "  invalid: [],",
        "});",
        'new RuleTester().run("max-depth", {}, { valid: [{ code: "getter-check;", options: [getterCalls] }], invalid: [] });',
      ].join("\n"),
    );

    const captured = await captureFromFiles({
      adapter: "eslint",
      files: [{ filePath: testFile, ruleName: "max-depth" }],
      sourceRoot: fixtureDirectory,
    });

    expect(captured.map((item) => [item.code, item.options])).toEqual([
      ["if (f) {}", [1]],
      ["if (shared) {}", [{ max: 1 }, { max: 1 }]],
      ["getter-check;", [0]],
    ]);
  });

  it("reads only own data options and never calls an options getter", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const testFile = path.join(fixtureDirectory, "own-data-options.test.mjs");
    await writeFile(
      testFile,
      [
        'import { RuleTester } from "eslint";',
        "let reads = 0;",
        'new RuleTester().run("demo-rule", {}, {',
        "  valid: [",
        '    { code: "getter;", get options() { reads += 1; return [true]; } },',
        '    Object.assign(Object.create({ options: [true] }), { code: "inherited;" }),',
        '    { code: "own-undefined;", options: undefined },',
        '    "control;",',
        "  ],",
        "  invalid: [],",
        "});",
        'new RuleTester().run("demo-rule", {}, { valid: [{ code: "reads-check;", options: [reads] }], invalid: [] });',
      ].join("\n"),
    );

    const captured = await captureFromFiles({
      adapter: "eslint",
      files: [{ filePath: testFile, ruleName: "demo-rule" }],
      sourceRoot: fixtureDirectory,
    });

    expect(captured.map((item) => [item.code, item.options])).toEqual([
      ["inherited;", []],
      ["control;", []],
      ["reads-check;", [0]],
    ]);
  });

  it("rejects proxy containers and prototypes without traps", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const testFile = path.join(fixtureDirectory, "proxy-options.test.mjs");
    await writeFile(
      testFile,
      [
        'import { RuleTester } from "eslint";',
        "let arrayReads = 0;",
        "let nestedProxyTraps = 0;",
        "let prototypeTraps = 0;",
        "const rootProxyArray = new Proxy([true], {",
        "  get(target, key) {",
        "    arrayReads += 1;",
        '    return key === "0" ? false : Reflect.get(target, key);',
        "  },",
        "});",
        "const nestedToJsonProxy = new Proxy({ ok: true }, {",
        "  get(target, key) {",
        "    nestedProxyTraps += 1;",
        '    return key === "toJSON" ? () => ({ ok: false }) : Reflect.get(target, key);',
        "  },",
        "});",
        "const proxyProto = new Proxy({}, {",
        "  has(target, key) { prototypeTraps += 1; return Reflect.has(target, key); },",
        "  get(target, key, receiver) { prototypeTraps += 1; return Reflect.get(target, key, receiver); },",
        "});",
        "const tester = new RuleTester();",
        'tester.run("demo-rule", {}, {',
        "  valid: [",
        '    { code: "root-proxy;", options: rootProxyArray },',
        '    { code: "nested-proxy;", options: [{ nested: nestedToJsonProxy }] },',
        '    { code: "object-proxy-proto;", options: [Object.create(proxyProto)] },',
        '    { code: "array-proxy-proto;", options: [Object.setPrototypeOf([1], proxyProto)] },',
        "  ],",
        "  invalid: [],",
        "});",
        'tester.run("demo-rule", {}, {',
        '  valid: [{ code: "traps-check;", options: [arrayReads, nestedProxyTraps, prototypeTraps] }],',
        "  invalid: [],",
        "});",
      ].join("\n"),
    );

    const captured = await captureFromFiles({
      adapter: "eslint",
      files: [{ filePath: testFile, ruleName: "demo-rule" }],
      sourceRoot: fixtureDirectory,
    });

    expect(captured.map((item) => [item.code, item.options])).toEqual([
      ["traps-check;", [0, 0, 0]],
    ]);
  });

  it("retains and merges construction defaults across CommonJS and ESM resets", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const cjsFile = path.join(fixtureDirectory, "defaults-cjs.cjs");
    const esmFile = path.join(fixtureDirectory, "defaults-esm.mjs");
    await Promise.all([
      writeFile(
        cjsFile,
        [
          'const { RuleTester } = require("eslint");',
          "RuleTester.setDefaultConfig({",
          "  languageOptions: {",
          "    ecmaVersion: 2017,",
          '    globals: { d: "readonly", disable: "readonly", falsy: "readonly", keep: "readonly", nullable: "readonly" },',
          "    parserOptions: { ecmaFeatures: { jsx: true } },",
          "  },",
          '  settings: { k: "d", nested: { fromDefault: true, keep: true, list: ["default"] }, s: "d" },',
          "});",
          'new RuleTester({ languageOptions: { sourceType: "script" } }).run("no-redeclare", {}, {',
          '  valid: [{ code: "var cjs = 1;" }],',
          "  invalid: [],",
          "});",
        ].join("\n"),
      ),
      writeFile(
        esmFile,
        [
          'import { RuleTester } from "eslint";',
          "const inherited = new RuleTester({",
          '  languageOptions: { globals: { c: "writable", keep: undefined }, sourceType: "script" },',
          '  settings: { nested: { fromConstructor: true, list: ["constructor"] }, s: "c" },',
          "});",
          'const overridden = new RuleTester({ languageOptions: { ecmaVersion: 2018, sourceType: "script" } });',
          "RuleTester.resetDefaultConfig();",
          'const afterReset = new RuleTester({ languageOptions: { sourceType: "script" } });',
          'inherited.run("no-redeclare", {}, {',
          "  valid: [",
          '    { code: "var a = 1;" },',
          "    {",
          '      code: "var b = 1;",',
          '      languageOptions: { ecmaVersion: "latest", globals: { disable: "off", falsy: false, keep: undefined, nullable: null, x: "readonly" } },',
          '      settings: { nested: { fromCase: true, keep: undefined, list: ["case"] }, s: "x" },',
          "    },",
          "  ],",
          "  invalid: [],",
          "});",
          'overridden.run("no-redeclare", {}, { valid: [{ code: "var c = 1;" }], invalid: [] });',
          'afterReset.run("no-redeclare", {}, { valid: [{ code: "var d = 1;" }], invalid: [] });',
        ].join("\n"),
      ),
    ]);

    const captured = await captureFromFiles({
      adapter: "eslint",
      files: [
        { filePath: cjsFile, ruleName: "no-redeclare" },
        { filePath: esmFile, ruleName: "no-redeclare" },
      ],
      sourceRoot: fixtureDirectory,
    });

    expect(
      captured.map((item) => [
        item.code,
        item.ecmaVersion,
        item.jsx,
        item.sourceType,
        item.globals,
        item.settings,
      ]),
    ).toEqual([
      [
        "var cjs = 1;",
        ES_2017,
        true,
        "script",
        DEFAULT_GLOBALS,
        DEFAULT_SETTINGS,
      ],
      [
        "var a = 1;",
        ES_2017,
        true,
        "script",
        { ...DEFAULT_GLOBALS, c: "writable" },
        {
          k: "d",
          nested: {
            fromConstructor: true,
            fromDefault: true,
            keep: true,
            list: ["constructor"],
          },
          s: "c",
        },
      ],
      [
        "var b = 1;",
        undefined,
        true,
        "script",
        {
          ...DEFAULT_GLOBALS,
          c: "writable",
          disable: "off",
          falsy: false,
          nullable: null,
          x: "readonly",
        },
        {
          k: "d",
          nested: {
            fromCase: true,
            fromConstructor: true,
            fromDefault: true,
            keep: true,
            list: ["case"],
          },
          s: "x",
        },
      ],
      [
        "var c = 1;",
        ES_2018,
        true,
        "script",
        DEFAULT_GLOBALS,
        DEFAULT_SETTINGS,
      ],
      ["var d = 1;", undefined, undefined, "script", undefined, undefined],
    ]);
  });

  it("keeps shared setup and global suites after a failed import", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const setupFile = path.join(fixtureDirectory, "setup.mjs");
    const firstTestFile = path.join(fixtureDirectory, "first.test.mjs");
    const missingTestFile = path.join(fixtureDirectory, "missing.test.mjs");
    const secondTestFile = path.join(fixtureDirectory, "second.test.mjs");
    await Promise.all([
      writeFile(
        setupFile,
        [
          'import { RuleTester } from "eslint";',
          "RuleTester.setDefaultConfig({ languageOptions: { ecmaVersion: 2017 } });",
        ].join("\n"),
      ),
      writeFile(
        firstTestFile,
        [
          'import "./setup.mjs";',
          'import { RuleTester } from "eslint";',
          'import { describe as vitestDescribe } from "vitest";',
          'new RuleTester({ languageOptions: { sourceType: "script" } }).run("no-redeclare", {}, { valid: [{ code: "var first = 1;" }], invalid: [] });',
          "vitestDescribe.each = () => () => {};",
          'throw new Error("after first run");',
        ].join("\n"),
      ),
      writeFile(
        secondTestFile,
        [
          'import "./setup.mjs";',
          'import { RuleTester } from "eslint";',
          'describe.each(["second"])("suite %s", (label) => {',
          '  new RuleTester({ languageOptions: { sourceType: "script" } }).run("no-redeclare", {}, { valid: [{ code: "var " + label + " = 1;" }], invalid: [] });',
          "});",
        ].join("\n"),
      ),
    ]);

    const captured = await captureFromFiles({
      adapter: "eslint",
      files: [
        { filePath: firstTestFile, ruleName: "no-redeclare" },
        { filePath: missingTestFile, ruleName: "no-redeclare" },
        { filePath: secondTestFile, ruleName: "no-redeclare" },
      ],
      sourceRoot: fixtureDirectory,
    });

    expect(captured.map((item) => [item.code, item.ecmaVersion])).toEqual([
      ["var first = 1;", ES_2017],
      ["var second = 1;", ES_2017],
    ]);
  });

  it("rejects null defaults and uses the current default accessor at construction", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const testFile = path.join(fixtureDirectory, "default-accessor.test.mjs");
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
        "const originalGetDefaultConfig = RuleTester.getDefaultConfig;",
        "RuleTester.getDefaultConfig = () => {",
        "  const current = originalGetDefaultConfig();",
        "  return {",
        "    ...current,",
        '    languageOptions: { ...current.languageOptions, sourceType: "script" },',
        "  };",
        "};",
        "const tester = new RuleTester();",
        "RuleTester.getDefaultConfig = originalGetDefaultConfig;",
        "RuleTester.resetDefaultConfig();",
        'tester.run("no-redeclare", {}, { valid: [{ code: "var globalThis = foo", options: [{ builtinGlobals: true }] }], invalid: [] });',
      ].join("\n"),
    );

    const captured = await captureFromFiles({
      adapter: "eslint",
      files: [{ filePath: testFile, ruleName: "no-redeclare" }],
      sourceRoot: fixtureDirectory,
    });

    const [capturedCase] = captured;
    expect.assert(capturedCase != null);
    expect(capturedCase.ecmaVersion).toBe(ES_2018);
    expect(capturedCase.sourceType).toBe("script");
    expect(
      runEslintOnCase({
        eslintRuleId: "no-redeclare",
        testCase: capturedCase,
      }),
    ).toBe("clean");
  });
});
