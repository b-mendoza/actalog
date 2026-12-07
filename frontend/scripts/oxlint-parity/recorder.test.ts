import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { ESLint } from "eslint";
import { afterEach, describe, expect, it } from "vitest";

import { runEslintOnCase } from "./eslint-runner.ts";
import { captureFromFiles } from "./recorder.ts";

const CASE_HASH_HEX_LENGTH = 16;
const EXPECTED_VALID_COUNT = 2;
const EXPECTED_INVALID_COUNT = 2;
const EXPECTED_IDENTITY_CASE_COUNT = 10;
const ECMA_VERSION_YEAR_OFFSET = 2009;
const ES_2015 = 2015;
const ES_2017 = 2017;
const ES_2018 = 2018;
const ES_2020 = 2020;
const temporaryDirectories: string[] = [];

const hashDemoRuleFilename = (filename: string) =>
  createHash("sha256")
    .update(
      JSON.stringify({
        filename,
        code: "const x = 1;",
        kind: "valid",
        options: [],
        rule: "demo-rule",
      }),
    )
    .digest("hex")
    .slice(0, CASE_HASH_HEX_LENGTH);

const createTemporaryFixtureDirectory = async () => {
  const directory = await mkdtemp(
    path.join(os.tmpdir(), "oxlint-parity-recorder-"),
  );
  temporaryDirectories.push(directory);
  return directory;
};

const captureEditionCases = async () => {
  const eslint = new ESLint({ overrideConfigFile: true });
  const config = await eslint.calculateConfigForFile("case.js");
  const currentEdition = config?.languageOptions["ecmaVersion"];
  expect.assert(typeof currentEdition === "number");

  const fixtureDirectory = await createTemporaryFixtureDirectory();
  const testFile = path.join(fixtureDirectory, "no-redeclare.test.mjs");
  await writeFile(
    testFile,
    `
    import { RuleTester } from "eslint";
    const code = "var globalThis = foo";
    const options = [{ builtinGlobals: true }];
    const run = (testerOptions, languageSettings) => {
      new RuleTester(testerOptions).run("no-redeclare", {}, {
        valid: languageSettings.map(settings => ({ code, options, ...settings })),
        invalid: [],
      });
    };
    run({ languageOptions: { sourceType: "script", ecmaVersion: 6 } }, [
      {},
      { parserOptions: { ecmaVersion: 2015 } },
      { languageOptions: { ecmaVersion: 2017 }, parserOptions: { ecmaVersion: 6 } },
      { languageOptions: { ecmaVersion: "latest" } },
    ]);
    run({ parserOptions: { sourceType: "script", ecmaVersion: 2017 } }, [
      {},
      { parserOptions: { ecmaVersion: "latest" } },
      { languageOptions: { ecmaVersion: ${String(currentEdition)} } },
      { parserOptions: { ecmaVersion: ${String(currentEdition - ECMA_VERSION_YEAR_OFFSET)} } },
    ]);
    run({ languageOptions: { sourceType: "script" } }, [{}]);
    `,
  );

  const captured = await captureFromFiles({
    adapter: "eslint",
    files: [{ filePath: testFile, ruleName: "no-redeclare" }],
    sourceRoot: fixtureDirectory,
  });
  expect(captured.failures).toEqual([]);
  return captured.cases;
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

  it("captures flat and legacy editions with case overrides and tester defaults", async () => {
    const cases = await captureEditionCases();
    expect(cases.map((item) => item.ecmaVersion)).toEqual([
      ES_2015,
      ES_2015,
      ES_2017,
      undefined,
      ES_2017,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("preserves the accepted-difference hash across editions", async () => {
    const cases = await captureEditionCases();
    expect(new Set(cases.map((item) => item.caseHash))).toEqual(
      new Set(["b2cd37a3625bb9d0"]),
    );
  });

  it("uses the recorded edition in isolated ESLint replay", () => {
    const testCase = {
      caseHash: "isolated-edition",
      code: "var globalThis = foo",
      ecmaVersion: ES_2015,
      hasCustomParser: false,
      kind: "valid" as const,
      options: [{ builtinGlobals: true }],
      rule: "no-redeclare",
      sourceType: "script" as const,
    };
    expect(
      runEslintOnCase({
        eslintRuleId: "no-redeclare",
        testCase,
        typeAware: false,
      }),
    ).toEqual({ parseError: false, reported: false });
  });

  it("captures nested flat parserEcmaVersion separately from language ecmaVersion without altering approval hashes", async () => {
    const fixtureDirectory = await createTemporaryFixtureDirectory();
    const testFile = path.join(fixtureDirectory, "parser-edition.test.mjs");
    await writeFile(
      testFile,
      [
        'import { RuleTester } from "eslint";',
        'const code = "var a = 1n; var a = 2n;";',
        'const errors = [{ messageId: "redeclared" }];',
        'new RuleTester({ languageOptions: { sourceType: "script" } }).run("no-redeclare", {}, {',
        "  valid: [],",
        "  invalid: [",
        "    { code, languageOptions: { ecmaVersion: 2018, parserOptions: { ecmaVersion: 2020 } }, errors },",
        '    { code, languageOptions: { ecmaVersion: 2018, parserOptions: { ecmaVersion: "latest" } }, errors },',
        "    { code, languageOptions: { ecmaVersion: 2018, parserOptions: { ecmaVersion: 2018 } }, errors },",
        "    { code, languageOptions: { parserOptions: { ecmaVersion: 2018 } }, errors },",
        '    { code, languageOptions: { parserOptions: { ecmaVersion: "latest" } }, errors },',
        "    { code, parserOptions: { ecmaVersion: 2018 }, errors },",
        "  ],",
        "});",
      ].join("\n"),
    );

    const captured = await captureFromFiles({
      adapter: "eslint",
      files: [{ filePath: testFile, ruleName: "no-redeclare" }],
      sourceRoot: fixtureDirectory,
    });

    expect(captured.failures).toEqual([]);
    expect(
      captured.cases.map((item) => [item.ecmaVersion, item.parserEcmaVersion]),
    ).toEqual([
      [ES_2018, ES_2020],
      [ES_2018, "latest"],
      [ES_2018, undefined],
      [undefined, ES_2018],
      [undefined, undefined],
      [ES_2018, undefined],
    ]);
    expect(new Set(captured.cases.map((item) => item.caseHash)).size).toBe(1);

    const [parser2020, parserLatest, parser2018] = captured.cases;
    expect.assert(
      parser2020 != null && parserLatest != null && parser2018 != null,
    );
    expect(
      [parser2020, parserLatest, parser2018].map((testCase) =>
        runEslintOnCase({
          eslintRuleId: "no-redeclare",
          testCase,
          typeAware: false,
        }),
      ),
    ).toEqual([
      { parseError: false, reported: true },
      { parseError: false, reported: true },
      { parseError: true, reported: false },
    ]);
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

  it("hashes absolute filenames inside sourceRoot relative to that root while keeping original filenames and external or relative paths unchanged", async () => {
    const [rootA, rootB] = await Promise.all([
      createTemporaryFixtureDirectory(),
      createTemporaryFixtureDirectory(),
    ]);
    const relativePath = "./fixtures/sample.js";
    const pairs = [rootA, rootB].map((root) => ({
      filePath: path.join(root, "demo-rule.test.mjs"),
      inside: path.join(root, "fixtures", "sample.js"),
      root,
      sibling: `${root}-sibling${path.sep}sample.js`,
    }));
    await Promise.all(
      pairs.map(async ({ filePath, inside, sibling }) =>
        writeFile(
          filePath,
          `import { RuleTester } from "eslint"; new RuleTester().run("demo-rule", {}, { valid: [${JSON.stringify(inside)}, ${JSON.stringify(relativePath)}, ${JSON.stringify(sibling)}].map((filename) => ({ code: "const x = 1;", filename })), invalid: [] });`,
        ),
      ),
    );
    const [capturedA, capturedB] = await Promise.all(
      pairs.map(async ({ filePath, root }) =>
        captureFromFiles({
          adapter: "eslint",
          files: [{ filePath, ruleName: "demo-rule" }],
          sourceRoot: root,
        }),
      ),
    );
    const [pairA, pairB] = pairs;
    expect.assert(
      pairA != null && pairB != null && capturedA != null && capturedB != null,
    );
    expect([capturedA.failures, capturedB.failures]).toEqual([[], []]);
    const insideHash = hashDemoRuleFilename("fixtures/sample.js");
    const relativeHash = hashDemoRuleFilename(relativePath);
    expect(
      capturedA.cases.map((item) => [item.caseHash, item.filename]),
    ).toEqual([
      [insideHash, pairA.inside],
      [relativeHash, relativePath],
      [hashDemoRuleFilename(pairA.sibling), pairA.sibling],
    ]);
    expect(
      capturedB.cases.map((item) => [item.caseHash, item.filename]),
    ).toEqual([
      [insideHash, pairB.inside],
      [relativeHash, relativePath],
      [hashDemoRuleFilename(pairB.sibling), pairB.sibling],
    ]);
    expect(capturedA.cases.at(-1)?.caseHash).not.toBe(
      capturedB.cases.at(-1)?.caseHash,
    );
  });
});
