import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { captureFromFiles } from "./recorder.ts";

const CASE_HASH_HEX_LENGTH = 16;
const EXPECTED_VALID_COUNT = 2;
const EXPECTED_INVALID_COUNT = 2;
const EXPECTED_IDENTITY_CASE_COUNT = 10;
const temporaryDirectories: string[] = [];

const createTemporaryFixtureDirectory = async () => {
  const directory = await mkdtemp(
    path.join(os.tmpdir(), "oxlint-parity-recorder-"),
  );
  temporaryDirectories.push(directory);
  return directory;
};

describe("upstream RuleTester stub recorder", () => {
  afterEach(async () => {
    const directories = temporaryDirectories.splice(0);
    await Promise.all(
      directories.map(async (directory) =>
        rm(directory, { force: true, recursive: true }),
      ),
    );
  });

  it("captures cases that use the TypeScript plugin's AST dependencies", async () => {
    const fixtureDirectory = await createTemporaryFixtureDirectory();
    const testFile = path.join(fixtureDirectory, "demo-rule.test.mjs");
    await writeFile(
      testFile,
      `
      import { RuleTester } from "@typescript-eslint/rule-tester";
      import { visitorKeys } from "@typescript-eslint/visitor-keys";
      new RuleTester().run("demo-rule", {}, {
        valid: [visitorKeys.Program.join(";")],
        invalid: [],
      });
    `,
    );

    const captured = await captureFromFiles({
      adapter: "typescript-eslint",
      files: [{ filePath: testFile, ruleName: "demo-rule" }],
      sourceRoot: fixtureDirectory,
    });

    expect(captured.failures).toEqual([]);
    expect(captured.cases.map(({ code }) => code)).toEqual(["body"]);
  });

  it("captures valid and invalid cases with options, languageOptions, settings, and custom parser flags", async () => {
    const fixtureDirectory = await createTemporaryFixtureDirectory();
    const testFile = path.join(fixtureDirectory, "demo-rule.test.mjs");

    await writeFile(
      testFile,
      [
        'import { RuleTester } from "eslint";',
        'const rule = { meta: { messages: { bad: "bad" } }, create: () => ({}) };',
        'const ruleTester = new RuleTester({ languageOptions: { sourceType: "module", parserOptions: { ecmaFeatures: { jsx: true } } }, settings: { react: { version: "19" } } });',
        'ruleTester.run("demo-rule", rule, {',
        "  valid: [",
        '    "const ok = 1;",',
        "    {",
        '      code: "const elem = <div />;",',
        "      options: [{ allowJsx: true }],",
        '      filename: "widget.jsx",',
        '      languageOptions: { globals: { customGlobal: "readonly" } },',
        "    },",
        "  ],",
        "  invalid: [",
        "    {",
        '      code: "var bad = 1;",',
        "      options: [{ strict: true }],",
        '      errors: [{ messageId: "bad" }],',
        "    },",
        "    {",
        '      code: "custom syntax",',
        "      languageOptions: { parser: { parseForESLint: () => ({}) } },",
        '      errors: [{ messageId: "bad" }],',
        "    },",
        "  ],",
        "});",
      ].join("\n"),
    );

    const captured = await captureFromFiles({
      adapter: "eslint",
      files: [{ filePath: testFile, ruleName: "demo-rule" }],
      sourceRoot: fixtureDirectory,
    });

    expect(captured.failures).toEqual([]);
    const validCases = captured.cases.filter((item) => item.kind === "valid");
    const invalidCases = captured.cases.filter(
      (item) => item.kind === "invalid",
    );

    expect(validCases).toHaveLength(EXPECTED_VALID_COUNT);
    expect(invalidCases).toHaveLength(EXPECTED_INVALID_COUNT);

    const jsxCase = validCases.find((item) => item.filename === "widget.jsx");
    expect.assert(jsxCase != null);
    expect(jsxCase.options).toEqual([{ allowJsx: true }]);
    expect(jsxCase.sourceType).toBe("module");
    expect(jsxCase.jsx).toBe(true);
    expect(jsxCase.globals).toEqual({ customGlobal: "readonly" });
    expect(jsxCase.settings).toEqual({ react: { version: "19" } });
    expect(jsxCase.hasCustomParser).toBe(false);

    const strictCase = invalidCases.find(
      (item) => item.code === "var bad = 1;",
    );
    expect.assert(strictCase != null);
    expect(strictCase.options).toEqual([{ strict: true }]);

    const customParserCase = invalidCases.find(
      (item) => item.code === "custom syntax",
    );
    expect.assert(customParserCase != null);
    expect(customParserCase.hasCustomParser).toBe(true);
  });

  it("hashes globals, order-independent nested settings, and active globalReturn while preserving legacy hashes", async () => {
    const fixtureDirectory = await createTemporaryFixtureDirectory();
    const testFile = path.join(fixtureDirectory, "identity-rule.test.mjs");

    await writeFile(
      testFile,
      [
        'import { RuleTester } from "eslint";',
        "const rule = { meta: {}, create: () => ({}) };",
        "new RuleTester().run('identity-rule', rule, {",
        "  valid: [",
        "    'const plain = 1;',",
        "    { code: 'const plain = 1;', languageOptions: { globals: { foo: 'readonly' } } },",
        "    { code: 'const plain = 1;', languageOptions: { globals: { foo: 'writable' } } },",
        "    { code: 'const plain = 1;', settings: { nested: { b: 2, a: 1 }, list: [{ y: 2, x: 1 }, { w: 4, z: 3 }] } },",
        "    { code: 'const plain = 1;', settings: { list: [{ x: 1, y: 2 }, { z: 3, w: 4 }], nested: { a: 1, b: 2 } } },",
        "    { code: 'const plain = 1;', settings: { list: [{ z: 3, w: 4 }, { x: 1, y: 2 }], nested: { a: 1, b: 2 } } },",
        "    { code: 'const plain = 1;', languageOptions: { parserOptions: { ecmaFeatures: { globalReturn: true } } } },",
        "    { code: 'const plain = 1;', parserOptions: { ecmaFeatures: { globalReturn: true } } },",
        "  ],",
        "  invalid: [],",
        "});",
        "new RuleTester({ parserOptions: { ecmaFeatures: { globalReturn: true } } }).run('identity-rule', rule, {",
        "  valid: [",
        "    { code: 'const plain = 1;', languageOptions: { parserOptions: { ecmaFeatures: { globalReturn: false } } } },",
        "    { code: 'const plain = 1;', parserOptions: { ecmaFeatures: { globalReturn: false } } },",
        "  ],",
        "  invalid: [],",
        "});",
      ].join("\n"),
    );

    const captured = await captureFromFiles({
      adapter: "eslint",
      files: [{ filePath: testFile, ruleName: "identity-rule" }],
      sourceRoot: fixtureDirectory,
    });

    expect(captured.failures).toEqual([]);
    expect(captured.cases).toHaveLength(EXPECTED_IDENTITY_CASE_COUNT);

    const [
      plainCase,
      readonlyGlobalCase,
      writableGlobalCase,
      settingsFirstOrderCase,
      settingsSwappedKeyOrderCase,
      settingsSwappedArrayOrderCase,
      flatGlobalReturnCase,
      legacyGlobalReturnCase,
      flatFalseOverrideCase,
      legacyFalseOverrideCase,
    ] = captured.cases;
    expect.assert(plainCase != null);
    expect.assert(readonlyGlobalCase != null);
    expect.assert(writableGlobalCase != null);
    expect.assert(settingsFirstOrderCase != null);
    expect.assert(settingsSwappedKeyOrderCase != null);
    expect.assert(settingsSwappedArrayOrderCase != null);
    expect.assert(flatGlobalReturnCase != null);
    expect.assert(legacyGlobalReturnCase != null);
    expect.assert(flatFalseOverrideCase != null);
    expect.assert(legacyFalseOverrideCase != null);

    const expectedLegacyHash = createHash("sha256")
      .update(
        JSON.stringify({
          code: "const plain = 1;",
          kind: "valid",
          options: [],
          rule: "identity-rule",
        }),
      )
      .digest("hex")
      .slice(0, CASE_HASH_HEX_LENGTH);

    expect(plainCase.caseHash).toBe(expectedLegacyHash);
    expect(readonlyGlobalCase.caseHash).not.toBe(plainCase.caseHash);
    expect(writableGlobalCase.caseHash).not.toBe(readonlyGlobalCase.caseHash);

    expect(settingsFirstOrderCase.caseHash).not.toBe(plainCase.caseHash);
    expect(settingsSwappedKeyOrderCase.caseHash).toBe(
      settingsFirstOrderCase.caseHash,
    );
    expect(settingsSwappedArrayOrderCase.caseHash).not.toBe(
      settingsFirstOrderCase.caseHash,
    );

    expect(flatGlobalReturnCase.globalReturn).toBe(true);
    expect(legacyGlobalReturnCase.globalReturn).toBe(true);
    expect(flatGlobalReturnCase.caseHash).toBe(legacyGlobalReturnCase.caseHash);
    expect(flatGlobalReturnCase.caseHash).not.toBe(plainCase.caseHash);

    expect(flatFalseOverrideCase.globalReturn).toBe(false);
    expect(legacyFalseOverrideCase.globalReturn).toBe(false);
    expect(flatFalseOverrideCase.caseHash).toBe(plainCase.caseHash);
    expect(legacyFalseOverrideCase.caseHash).toBe(plainCase.caseHash);
  });
});
