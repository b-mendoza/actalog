import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { captureFromFiles } from "./recorder.ts";

const EXPECTED_LOSSY_FAILURE_COUNT = 6;
const EXPECTED_SURVIVING_DEPTH = 2;
const temporaryDirectories: string[] = [];

const createTemporaryFixtureDirectory = async () => {
  const directory = await mkdtemp(
    path.join(os.tmpdir(), "oxlint-parity-normalizer-"),
  );
  temporaryDirectories.push(directory);
  return directory;
};

describe("RuleTester capture normalization and defaults", () => {
  afterEach(async () => {
    const directories = temporaryDirectories.splice(0);
    await Promise.all(
      directories.map(async (directory) =>
        rm(directory, { force: true, recursive: true }),
      ),
    );
  });

  it("rejects negative zero, arrays with extra properties, non-enumerable toJSON, and accessors without calling getters", async () => {
    const fixtureDirectory = await createTemporaryFixtureDirectory();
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
        "const accessorOption = {",
        "  get flag() {",
        "    getterCalls += 1;",
        "    return true;",
        "  },",
        "};",
        "const cyclic = {};",
        "cyclic.self = cyclic;",
        'new RuleTester().run("max-depth", {}, {',
        "  valid: [",
        '    { code: "if (a) {}", options: [-0] },',
        '    { code: "if (b) {}", options: [extraPropArray] },',
        '    { code: "if (c) {}", options: [nonEnumToJson] },',
        '    { code: "if (d) {}", options: [accessorOption] },',
        '    { code: "if (e) {}", options: [cyclic] },',
        '    { code: "if (g) { if (h) {} }", options: [Infinity] },',
        '    { code: "if (f) {}", options: [1] },',
        "  ],",
        "  invalid: [],",
        "});",
        'if (getterCalls !== 0) { throw new Error("getter was invoked"); }',
      ].join("\n"),
    );

    const captured = await captureFromFiles({
      adapter: "eslint",
      files: [{ filePath: testFile, ruleName: "max-depth" }],
      sourceRoot: fixtureDirectory,
    });

    expect(captured.cases.map((item) => [item.code, item.options])).toEqual([
      ["if (f) {}", [1]],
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

  it("keeps throwing option getters and hostile proxies inside the per-case unsupported-options boundary", async () => {
    const fixtureDirectory = await createTemporaryFixtureDirectory();
    const testFile = path.join(fixtureDirectory, "throwing-options.test.mjs");
    await writeFile(
      testFile,
      [
        'import { RuleTester } from "eslint";',
        "let readCount = 0;",
        "const throwsOnSecondRead = {",
        "  get value() {",
        "    readCount += 1;",
        '    if (readCount > 1) { throw new Error("second read boom"); }',
        "    return 1;",
        "  },",
        "};",
        "const hostileProxy = new Proxy({}, {",
        '  ownKeys() { throw new Error("proxy boom"); },',
        "});",
        "const throwingCaseOptions = {",
        '  code: "if (c) {}",',
        '  get options() { throw new Error("options getter boom"); },',
        "};",
        'new RuleTester().run("max-depth", {}, {',
        "  valid: [",
        '    { code: "if (a) {}", options: [throwsOnSecondRead] },',
        '    { code: "if (b) {}", options: [hostileProxy] },',
        "    throwingCaseOptions,",
        '    { code: "if (after) {}", options: [2] },',
        "  ],",
        "  invalid: [],",
        "});",
      ].join("\n"),
    );

    const captured = await captureFromFiles({
      adapter: "eslint",
      files: [{ filePath: testFile, ruleName: "max-depth" }],
      sourceRoot: fixtureDirectory,
    });

    expect(captured.cases.map((item) => [item.code, item.options])).toEqual([
      ["if (after) {}", [EXPECTED_SURVIVING_DEPTH]],
    ]);
    expect(
      captured.failures.map((item) => [
        item.filePath,
        item.kind,
        item.ruleName,
      ]),
    ).toEqual([
      [testFile, "unsupported-options", "max-depth"],
      [testFile, "unsupported-options", "max-depth"],
      [testFile, "unsupported-options", "max-depth"],
    ]);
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
    const fixtureDirectory = await createTemporaryFixtureDirectory();
    const testFile = path.join(fixtureDirectory, "case-options.test.mjs");
    await writeFile(
      testFile,
      [
        'import { RuleTester } from "eslint";',
        "let reads = 0;",
        `new RuleTester().run("demo-rule", {}, { valid: [${testCase}, "y;"], invalid: [] });`,
        'if (reads !== 0) throw new Error("the options getter or proxy trap was called");',
      ].join("\n"),
    );

    const captured = await captureFromFiles({
      adapter: "eslint",
      files: [{ filePath: testFile, ruleName: "demo-rule" }],
      sourceRoot: fixtureDirectory,
    });

    expect(captured.failures.map((item) => item.kind)).toEqual(
      unsupported ? ["unsupported-options"] : [],
    );
    expect(captured.cases.map((item) => [item.code, item.options])).toEqual(
      unsupported
        ? [["y;", []]]
        : [
            ["x;", []],
            ["y;", []],
          ],
    );
  });
});
