import { createHash } from "node:crypto";
import { symlink, writeFile } from "node:fs/promises";
import path from "node:path";

import { ESLint } from "eslint";
import { describe, expect, it, onTestFinished } from "vitest";

import { runEslintOnCase } from "./eslint-runner.ts";
import { doesMatchConfiguredOptions } from "./oxlint-config.ts";
import { createTemporaryDirectory } from "./parity-test-helpers.ts";
import { captureFromFiles } from "./recorder.ts";

const CASE_HASH_HEX_LENGTH = 16;
const EXPECTED_VALID_COUNT = 2;
const EXPECTED_INVALID_COUNT = 2;
const EXPECTED_IDENTITY_CASE_COUNT = 14;
const ECMA_VERSION_YEAR_OFFSET = 2009;
const ES_2015 = 2015;
const ES_2017 = 2017;
const ES_2018 = 2018;
const ES_2020 = 2020;
const LARGE_OUTPUT_REPEAT_COUNT = 1_500_000;
const SHORT_WORKER_TIMEOUT_MS = 200;
const WORKER_TIMEOUT_ERROR_PATTERN = /abort|timeout/iv;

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

const createFixtureDirectory = async () =>
  createTemporaryDirectory("oxlint-parity-recorder-", onTestFinished);

const captureSingleTestFile = async (input: {
  readonly adapter?: string;
  readonly filename?: string;
  readonly ruleName: string;
  readonly source: string;
}) => {
  const fixtureDirectory = await createFixtureDirectory();
  const testFile = path.join(
    fixtureDirectory,
    input.filename ?? `${input.ruleName}.test.mjs`,
  );
  await writeFile(testFile, input.source);
  return captureFromFiles({
    adapter: input.adapter ?? "eslint",
    files: [{ filePath: testFile, ruleName: input.ruleName }],
    sourceRoot: fixtureDirectory,
  });
};

describe("upstream RuleTester stub recorder", () => {
  it("captures cases that use the TypeScript plugin's AST dependencies", async () => {
    const captured = await captureSingleTestFile({
      adapter: "typescript-eslint",
      ruleName: "demo-rule",
      source: `import { RuleTester } from "@typescript-eslint/rule-tester";
import { visitorKeys } from "@typescript-eslint/visitor-keys";
new RuleTester().run("demo-rule", {}, {
  valid: [visitorKeys.Program.join(";")],
  invalid: [],
});`,
    });

    expect(captured.failures).toEqual([]);
    expect(captured.cases.map(({ code }) => code)).toEqual(["body"]);
  });

  it("captures valid and invalid cases and replays JSX, options, and custom parser flags", async () => {
    const captured = await captureSingleTestFile({
      ruleName: "demo-rule",
      source: `import { RuleTester } from "eslint";
const rule = { meta: { messages: { bad: "bad" } }, create: () => ({}) };
const ruleTester = new RuleTester({ languageOptions: { sourceType: "module", parserOptions: { ecmaFeatures: { jsx: true } } }, settings: { react: { version: "19" } } });
ruleTester.run("demo-rule", rule, {
  valid: [
    "const ok = 1;",
    { code: "const elem = <div />;", options: [{ allowJsx: true }], filename: "widget.jsx", languageOptions: { globals: { customGlobal: "readonly" } } },
  ],
  invalid: [
    { code: "var bad = 1;", options: [{ strict: true }], errors: [{ messageId: "bad" }] },
    { code: "custom syntax", languageOptions: { parser: { parseForESLint: () => ({}) } }, errors: [{ messageId: "bad" }] },
  ],
});`,
    });

    expect(captured.failures).toEqual([]);
    const validCases = captured.cases.filter((item) => item.kind === "valid");
    const invalidCases = captured.cases.filter(
      (item) => item.kind === "invalid",
    );
    expect(validCases).toHaveLength(EXPECTED_VALID_COUNT);
    expect(invalidCases).toHaveLength(EXPECTED_INVALID_COUNT);

    const jsxCase = validCases.find((item) => item.filename === "widget.jsx");
    const strictCase = invalidCases.find(
      (item) => item.code === "var bad = 1;",
    );
    const customParserCase = invalidCases.find(
      (item) => item.code === "custom syntax",
    );
    expect.assert(
      jsxCase != null && strictCase != null && customParserCase != null,
    );
    expect([
      jsxCase.options,
      jsxCase.hasCustomParser,
      strictCase.options,
      customParserCase.hasCustomParser,
    ]).toEqual([[{ allowJsx: true }], false, [{ strict: true }], true]);
    expect(
      [jsxCase, strictCase].map((testCase) =>
        runEslintOnCase({
          eslintRuleId: "no-var",
          testCase: { ...testCase, options: [] },
        }),
      ),
    ).toEqual(["clean", "report"]);
  });

  it("captures flat and legacy editions with identical approval hashes and replays each edition in ESLint", async () => {
    const eslint = new ESLint({ overrideConfigFile: true });
    const config = await eslint.calculateConfigForFile("case.js");
    const currentEdition = config?.languageOptions["ecmaVersion"];
    expect.assert(typeof currentEdition === "number");

    const captured = await captureSingleTestFile({
      ruleName: "no-redeclare",
      source: `import { RuleTester } from "eslint";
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
run({ languageOptions: { sourceType: "script" } }, [{}]);`,
    });

    expect(captured.failures).toEqual([]);
    expect(new Set(captured.cases.map((item) => item.caseHash))).toEqual(
      new Set(["b2cd37a3625bb9d0"]),
    );
    expect(
      captured.cases.map((testCase) => [
        testCase.ecmaVersion,
        runEslintOnCase({ eslintRuleId: "no-redeclare", testCase }),
      ]),
    ).toEqual([
      [ES_2015, "clean"],
      [ES_2015, "clean"],
      [ES_2017, "clean"],
      [undefined, "report"],
      [ES_2017, "clean"],
      [undefined, "report"],
      [undefined, "report"],
      [undefined, "report"],
      [undefined, "report"],
    ]);
  });

  it("captures nested flat parserEcmaVersion separately from language ecmaVersion without altering approval hashes", async () => {
    const captured = await captureSingleTestFile({
      filename: "parser-edition.test.mjs",
      ruleName: "no-redeclare",
      source: `import { RuleTester } from "eslint";
const code = "var a = 1n; var a = 2n;";
const errors = [{ messageId: "redeclared" }];
new RuleTester({ languageOptions: { sourceType: "script" } }).run("no-redeclare", {}, {
  valid: [],
  invalid: [
    { code, languageOptions: { ecmaVersion: 2018, parserOptions: { ecmaVersion: 2020 } }, errors },
    { code, languageOptions: { ecmaVersion: 2018, parserOptions: { ecmaVersion: "latest" } }, errors },
    { code, languageOptions: { ecmaVersion: 2018, parserOptions: { ecmaVersion: 2018 } }, errors },
    { code, languageOptions: { parserOptions: { ecmaVersion: 2018 } }, errors },
    { code, languageOptions: { parserOptions: { ecmaVersion: "latest" } }, errors },
    { code, parserOptions: { ecmaVersion: 2018 }, errors },
  ],
});`,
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
        runEslintOnCase({ eslintRuleId: "no-redeclare", testCase }),
      ),
    ).toEqual(["report", "report", "parse-error"]);
  });

  it("hashes globals, order-independent nested settings, equal-collation keys, and active globalReturn while preserving legacy hashes", async () => {
    const captured = await captureSingleTestFile({
      ruleName: "identity-rule",
      source: `import { RuleTester } from "eslint";
const rule = { meta: {}, create: () => ({}) };
new RuleTester().run("identity-rule", rule, {
  valid: [
    "const plain = 1;",
    { code: "const plain = 1;", languageOptions: { globals: { foo: "readonly" } } },
    { code: "const plain = 1;", languageOptions: { globals: { foo: "writable" } } },
    { code: "const plain = 1;", settings: { nested: { b: 2, a: 1 }, list: [{ y: 2, x: 1 }, { w: 4, z: 3 }] } },
    { code: "const plain = 1;", settings: { list: [{ x: 1, y: 2 }, { z: 3, w: 4 }], nested: { a: 1, b: 2 } } },
    { code: "const plain = 1;", settings: { list: [{ z: 3, w: 4 }, { x: 1, y: 2 }], nested: { a: 1, b: 2 } } },
    { code: "const plain = 1;", languageOptions: { parserOptions: { ecmaFeatures: { globalReturn: true } } } },
    { code: "const plain = 1;", parserOptions: { ecmaFeatures: { globalReturn: true } } },
    { code: "const plain = 1;", settings: { "\\u00e9": 1, "e\\u0301": 2 } },
    { code: "const plain = 1;", settings: { "e\\u0301": 2, "\\u00e9": 1 } },
    { code: "const plain = 1;", options: [{ a: 1, b: 2 }] },
    { code: "const plain = 1;", options: [{ b: 2, a: 1 }] },
  ],
  invalid: [],
});
new RuleTester({ parserOptions: { ecmaFeatures: { globalReturn: true } } }).run("identity-rule", rule, {
  valid: [
    { code: "const plain = 1;", languageOptions: { parserOptions: { ecmaFeatures: { globalReturn: false } } } },
    { code: "const plain = 1;", parserOptions: { ecmaFeatures: { globalReturn: false } } },
  ],
  invalid: [],
});`,
    });

    expect(captured.failures).toEqual([]);
    expect(captured.cases).toHaveLength(EXPECTED_IDENTITY_CASE_COUNT);

    const [
      plainHash,
      readonlyHash,
      writableHash,
      settingsAHash,
      settingsBHash,
      settingsCHash,
      flatGlobalReturnHash,
      legacyGlobalReturnHash,
      collationAHash,
      collationBHash,
      optionsABHash,
      optionsBAHash,
      flatFalseHash,
      legacyFalseHash,
    ] = captured.cases.map((item) => item.caseHash);

    const expectedLegacyHash = createHash("sha256")
      .update(
        '{"code":"const plain = 1;","kind":"valid","options":[],"rule":"identity-rule"}',
      )
      .digest("hex")
      .slice(0, CASE_HASH_HEX_LENGTH);

    expect(plainHash).toBe(expectedLegacyHash);
    expect(readonlyHash).not.toBe(plainHash);
    expect(writableHash).not.toBe(readonlyHash);
    expect(settingsAHash).not.toBe(plainHash);
    expect(settingsBHash).toBe(settingsAHash);
    expect(settingsCHash).not.toBe(settingsAHash);
    expect(collationAHash).toBe(collationBHash);
    expect([optionsABHash, optionsBAHash]).toEqual([
      "e38611e5c5515bd3",
      "71c870bce727985b",
    ]);
    expect(
      captured.cases
        .filter((item) => item.options.length > 0)
        .map((item) =>
          doesMatchConfiguredOptions([[{ a: 1, b: 2 }]], item.options),
        ),
    ).toEqual([true, true]);
    expect(flatGlobalReturnHash).toBe(legacyGlobalReturnHash);
    expect(flatGlobalReturnHash).not.toBe(plainHash);
    expect([flatFalseHash, legacyFalseHash]).toEqual([plainHash, plainHash]);
    expect(
      captured.cases
        .filter((item) => item.globalReturn != null)
        .map((item) => item.globalReturn),
    ).toEqual([true, true, false, false]);
  });

  it("hashes absolute filenames inside sourceRoot and its symlink spelling relative to that root while preserving original filenames", async () => {
    const [rootA, rootB, linkParent] = await Promise.all([
      createFixtureDirectory(),
      createFixtureDirectory(),
      createFixtureDirectory(),
    ]);
    const linkedRootA = path.join(linkParent, "linked-root");
    await symlink(rootA, linkedRootA);
    const relativePath = "./fixtures/sample.js";
    const runs = [
      {
        filenames: [
          path.join(linkedRootA, "fixtures", "sample.js"),
          path.join(rootA, "fixtures", "sample.js"),
          relativePath,
          `${rootA}-sibling${path.sep}sample.js`,
        ],
        root: linkedRootA,
      },
      {
        filenames: [
          path.join(rootB, "fixtures", "sample.js"),
          relativePath,
          `${rootB}-sibling${path.sep}sample.js`,
        ],
        root: rootB,
      },
    ];
    const [capturedA, capturedB] = await Promise.all(
      runs.map(async ({ filenames, root }) => {
        const filePath = path.join(root, "demo-rule.test.mjs");
        await writeFile(
          filePath,
          `import { RuleTester } from "eslint"; new RuleTester().run("demo-rule", {}, { valid: ${JSON.stringify(filenames)}.map((filename) => ({ code: "const x = 1;", filename })), invalid: [] });`,
        );
        return captureFromFiles({
          adapter: "eslint",
          files: [{ filePath, ruleName: "demo-rule" }],
          sourceRoot: root,
        });
      }),
    );
    expect.assert(capturedA != null && capturedB != null);
    expect([capturedA.failures, capturedB.failures]).toEqual([[], []]);
    const insideHash = hashDemoRuleFilename("fixtures/sample.js");
    const relativeHash = hashDemoRuleFilename(relativePath);
    const [runA, runB] = runs;
    expect.assert(runA != null && runB != null);
    const [insideLinked, insideReal, , siblingA] = runA.filenames;
    const [insideB, , siblingB] = runB.filenames;
    expect.assert(siblingA != null && siblingB != null);
    expect(
      capturedA.cases.map((item) => [item.caseHash, item.filename]),
    ).toEqual([
      [insideHash, insideLinked],
      [insideHash, insideReal],
      [relativeHash, relativePath],
      [hashDemoRuleFilename(siblingA), siblingA],
    ]);
    expect(
      capturedB.cases.map((item) => [item.caseHash, item.filename]),
    ).toEqual([
      [insideHash, insideB],
      [relativeHash, relativePath],
      [hashDemoRuleFilename(siblingB), siblingB],
    ]);
    expect(capturedA.cases.at(-1)?.caseHash).not.toBe(
      capturedB.cases.at(-1)?.caseHash,
    );
  });

  it("returns empty results for empty file lists and streams multi-megabyte worker output without a buffer cap", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    expect(
      await captureFromFiles({
        adapter: "eslint",
        files: [],
        sourceRoot: fixtureDirectory,
      }),
    ).toEqual({ cases: [], failures: [] });

    const captured = await captureSingleTestFile({
      filename: "large.test.mjs",
      ruleName: "demo-rule",
      source: `import { RuleTester } from "eslint"; new RuleTester().run("demo-rule", {}, { valid: ["const s = '" + "a".repeat(${String(LARGE_OUTPUT_REPEAT_COUNT)}) + "';"], invalid: [] });`,
    });
    expect(captured.failures).toEqual([]);
    expect(captured.cases).toHaveLength(1);
    expect(captured.cases[0]?.code.length).toBeGreaterThan(
      LARGE_OUTPUT_REPEAT_COUNT,
    );
  });

  it("rejects blank file load errors from the worker", async () => {
    await expect(
      captureSingleTestFile({
        ruleName: "demo-rule",
        source: 'throw new Error("");',
      }),
    ).rejects.toThrow("Capture worker exited with code");
  });

  it("rejects nonzero worker exits, noisy stdout, and worker timeouts", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const nonzeroFile = path.join(fixtureDirectory, "nonzero.test.mjs");
    const noisyFile = path.join(fixtureDirectory, "noisy.test.mjs");
    const hangFile = path.join(fixtureDirectory, "hang.test.mjs");
    await Promise.all([
      writeFile(
        nonzeroFile,
        'process.stdout.write(JSON.stringify({ cases: [], failures: [] })); process.stderr.write("worker boom"); process.exit(2);',
      ),
      writeFile(noisyFile, 'process.stdout.write("unexpected noise");'),
      writeFile(
        hangFile,
        "await new Promise((resolve) => { setTimeout(resolve, 60_000); });",
      ),
    ]);

    await expect(
      captureFromFiles({
        adapter: "eslint",
        files: [{ filePath: nonzeroFile, ruleName: "demo-rule" }],
        sourceRoot: fixtureDirectory,
      }),
    ).rejects.toThrow("Capture worker exited with code 2: worker boom");
    await expect(
      captureFromFiles({
        adapter: "eslint",
        files: [{ filePath: noisyFile, ruleName: "demo-rule" }],
        sourceRoot: fixtureDirectory,
      }),
    ).rejects.toThrow(SyntaxError);
    await expect(
      captureFromFiles(
        {
          adapter: "eslint",
          files: [{ filePath: hangFile, ruleName: "demo-rule" }],
          sourceRoot: fixtureDirectory,
        },
        { timeoutMs: SHORT_WORKER_TIMEOUT_MS },
      ),
    ).rejects.toThrow(WORKER_TIMEOUT_ERROR_PATTERN);
  });
});
