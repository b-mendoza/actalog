import { symlink, writeFile } from "node:fs/promises";
import path from "node:path";

import { ESLint } from "eslint";
import { describe, expect, it, onTestFinished } from "vitest";

import { runEslintOnCase } from "./eslint-runner.ts";
import { createTemporaryDirectory } from "./parity-test-helpers.ts";
import { captureFromFiles } from "./recorder.ts";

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

    expect(captured.map(({ code }) => code)).toEqual(["body"]);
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

    const validCases = captured.filter((item) => item.kind === "valid");
    const invalidCases = captured.filter((item) => item.kind === "invalid");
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

  it("normalizes language and parser editions without changing approval identity", async () => {
    const eslint = new ESLint({ overrideConfigFile: true });
    const config = await eslint.calculateConfigForFile("case.js");
    const currentEdition = config?.languageOptions["ecmaVersion"];
    expect.assert(typeof currentEdition === "number");

    const captured = await captureSingleTestFile({
      ruleName: "no-redeclare",
      source: `import { RuleTester } from "eslint";
const globalThisCode = "var globalThis = foo";
const options = [{ builtinGlobals: true }];
const run = (testerOptions, languageSettings) => {
  new RuleTester(testerOptions).run("no-redeclare", {}, {
    valid: languageSettings.map(settings => ({ code: globalThisCode, options, ...settings })),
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
const bigIntCode = "var a = 1n; var a = 2n;";
const errors = [{ messageId: "redeclared" }];
new RuleTester({ languageOptions: { sourceType: "script" } }).run("no-redeclare", {}, {
  valid: [],
  invalid: [
    { code: bigIntCode, languageOptions: { ecmaVersion: 2018, parserOptions: { ecmaVersion: 2020 } }, errors },
    { code: bigIntCode, languageOptions: { ecmaVersion: 2018, parserOptions: { ecmaVersion: "latest" } }, errors },
    { code: bigIntCode, languageOptions: { ecmaVersion: 2018, parserOptions: { ecmaVersion: 2018 } }, errors },
    { code: bigIntCode, languageOptions: { parserOptions: { ecmaVersion: 2018 } }, errors },
    { code: bigIntCode, languageOptions: { parserOptions: { ecmaVersion: "latest" } }, errors },
    { code: bigIntCode, parserOptions: { ecmaVersion: 2018 }, errors },
  ],
});`,
    });

    const globalThisCases = captured.filter((item) => item.kind === "valid");
    const bigIntCases = captured.filter((item) => item.kind === "invalid");
    expect(new Set(globalThisCases.map((item) => item.caseHash)).size).toBe(1);
    expect(new Set(bigIntCases.map((item) => item.caseHash)).size).toBe(1);
    expect(
      globalThisCases.map((testCase) => [
        testCase.ecmaVersion,
        testCase.parserEcmaVersion,
        runEslintOnCase({ eslintRuleId: "no-redeclare", testCase }),
      ]),
    ).toEqual([
      [ES_2015, undefined, "clean"],
      [ES_2015, undefined, "clean"],
      [ES_2017, undefined, "clean"],
      [undefined, undefined, "report"],
      [ES_2017, undefined, "clean"],
      [undefined, undefined, "report"],
      [undefined, undefined, "report"],
      [undefined, undefined, "report"],
      [undefined, undefined, "report"],
    ]);
    expect(
      bigIntCases.map((testCase) => [
        testCase.ecmaVersion,
        testCase.parserEcmaVersion,
        runEslintOnCase({ eslintRuleId: "no-redeclare", testCase }),
      ]),
    ).toEqual([
      [ES_2018, ES_2020, "report"],
      [ES_2018, "latest", "report"],
      [ES_2018, undefined, "parse-error"],
      [undefined, ES_2018, "parse-error"],
      [undefined, undefined, "report"],
      [ES_2018, undefined, "parse-error"],
    ]);
  });

  it("keeps legacy approvals and distinguishes effective globals settings and options", async () => {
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

    expect(captured).toHaveLength(EXPECTED_IDENTITY_CASE_COUNT);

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
    ] = captured.map((item) => item.caseHash);

    expect(plainHash).toBe("ece178bae88e7d4f");
    expect(readonlyHash).not.toBe(plainHash);
    expect(writableHash).not.toBe(plainHash);
    expect(writableHash).not.toBe(readonlyHash);
    expect(settingsAHash).not.toBe(plainHash);
    expect(settingsBHash).toBe(settingsAHash);
    expect(settingsCHash).not.toBe(settingsAHash);
    expect(collationAHash).toBe(collationBHash);
    expect(optionsABHash).not.toBe(optionsBAHash);
    expect(flatGlobalReturnHash).toBe(legacyGlobalReturnHash);
    expect(flatGlobalReturnHash).not.toBe(plainHash);
    expect([flatFalseHash, legacyFalseHash]).toEqual([plainHash, plainHash]);
    expect(
      captured
        .filter((item) => item.globalReturn != null)
        .map((item) => item.globalReturn),
    ).toEqual([true, true, false, false]);
  });

  it("normalizes only in-root filenames for approvals and retains original paths", async () => {
    const [rootA, rootB, linkParent] = await Promise.all([
      createFixtureDirectory(),
      createFixtureDirectory(),
      createFixtureDirectory(),
    ]);
    const linkedRootA = path.join(linkParent, "linked-root");
    await symlink(rootA, linkedRootA);
    const normalizedPath = "fixtures/sample.js";
    const relativePath = "./fixtures/sample.js";
    const runs = [
      {
        filenames: [
          path.join(linkedRootA, "fixtures", "sample.js"),
          path.join(rootA, "fixtures", "sample.js"),
          normalizedPath,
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
    const [runA, runB] = runs;
    expect.assert(runA != null && runB != null);
    expect(capturedA.map((item) => item.filename)).toEqual(runA.filenames);
    expect(capturedB.map((item) => item.filename)).toEqual(runB.filenames);

    const [linkedHash, realHash, normalizedHash, relativeAHash, siblingAHash] =
      capturedA.map((item) => item.caseHash);
    const [insideBHash, relativeBHash, siblingBHash] = capturedB.map(
      (item) => item.caseHash,
    );
    expect([linkedHash, realHash, insideBHash]).toEqual([
      normalizedHash,
      normalizedHash,
      normalizedHash,
    ]);
    expect(relativeAHash).toBe(relativeBHash);
    expect(relativeAHash).not.toBe(normalizedHash);
    expect(siblingAHash).not.toBe(siblingBHash);
    expect(siblingAHash).not.toBe(normalizedHash);
  });

  it("aborts a capture worker that exceeds its deadline", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const hangFile = path.join(fixtureDirectory, "hang.test.mjs");
    await writeFile(
      hangFile,
      "await new Promise((resolve) => { setTimeout(resolve, 60_000); });",
    );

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

  it("returns empty results for empty file lists and streams multi-megabyte worker output without a buffer cap", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    expect(
      await captureFromFiles({
        adapter: "eslint",
        files: [],
        sourceRoot: fixtureDirectory,
      }),
    ).toEqual([]);

    const captured = await captureSingleTestFile({
      filename: "large.test.mjs",
      ruleName: "demo-rule",
      source: `import { RuleTester } from "eslint"; new RuleTester().run("demo-rule", {}, { valid: ["const s = '" + "a".repeat(${String(LARGE_OUTPUT_REPEAT_COUNT)}) + "';"], invalid: [] });`,
    });
    expect(captured).toHaveLength(1);
    expect(captured[0]?.code.length).toBeGreaterThan(LARGE_OUTPUT_REPEAT_COUNT);
  });

  it("keeps captured cases when a file throws a blank load error", async () => {
    const captured = await captureSingleTestFile({
      ruleName: "demo-rule",
      source:
        'import { RuleTester } from "eslint"; new RuleTester().run("demo-rule", {}, { valid: ["x;"], invalid: [] }); throw new Error("");',
    });
    expect(captured.map((item) => item.code)).toStrictEqual(["x;"]);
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
