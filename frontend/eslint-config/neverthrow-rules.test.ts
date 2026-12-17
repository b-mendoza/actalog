import path from "node:path";

import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

import { SEVERITY_LEVELS } from "./constants.ts";

const TYPED_LINT_SETUP_TIMEOUT_MS = 30_000;
const RULE_ID = "neverthrow/must-use-result";
const NO_RESULT_UNWRAP_RULE_ID = "actalog/no-result-unwrap";
const JAVASCRIPT_SCRIPT_PATH = "scripts/check-result.mjs";

const resultCases = [
  [
    "checks discarded async Results through void and both await orders",
    import.meta.filename,
    [
      'import { errAsync } from "neverthrow";',
      'void (errAsync("failed") satisfies PromiseLike<unknown>);',
      'void (Promise.resolve("value") satisfies PromiseLike<unknown>);',
      "export const run = async () => {",
      '  (await errAsync("failed")) as unknown;',
      '  await (errAsync("failed") as unknown);',
      '  const result = await (errAsync("failed") satisfies PromiseLike<unknown>);',
      "  if (result.isErr()) { throw result.error; }",
      "  return result.value;",
      "};",
    ].join("\n"),
    [
      { ruleId: RULE_ID, line: 2 },
      { ruleId: RULE_ID, line: 5 },
      { ruleId: RULE_ID, line: 6 },
    ],
  ],
  [
    "reports an awaited Result and a chained receiver only once each",
    import.meta.filename,
    [
      'import { err, errAsync, type ResultAsync } from "neverthrow";',
      "export const run = async () => {",
      '  await (errAsync("failed") as ResultAsync<unknown, string>);',
      "};",
      'err("failed").mapErr((text) => text) as unknown;',
    ].join("\n"),
    [
      { ruleId: RULE_ID, line: 3 },
      { ruleId: RULE_ID, line: 5 },
    ],
  ],
  [
    "reports only the discarded result in a JavaScript script",
    JAVASCRIPT_SCRIPT_PATH,
    [
      'import { err } from "neverthrow";',
      'err("discarded");',
      'const checked = err("checked");',
      "if (checked.isErr()) { throw checked.error; }",
    ].join("\n"),
    [{ ruleId: RULE_ID, line: 2 }],
  ],
  [
    "rejects a result unwrap with the real ESLint configuration",
    import.meta.filename,
    'import { okAsync } from "neverthrow"; export const run = () => okAsync("value").unwrapOr("");',
    [{ ruleId: NO_RESULT_UNWRAP_RULE_ID, line: 1 }],
  ],
] as const;

describe("neverthrow policy after the Oxlint bridge", () => {
  const linter = new ESLint({
    cwd: path.join(import.meta.dirname, ".."),
    overrideConfigFile: path.join(
      import.meta.dirname,
      "..",
      "eslint.config.ts",
    ),
    overrideConfig: {
      languageOptions: {
        parserOptions: {
          projectService: {
            allowDefaultProject: [JAVASCRIPT_SCRIPT_PATH],
            defaultProject: "tsconfig.node.json",
          },
        },
      },
    },
    ruleFilter: ({ ruleId }) =>
      ruleId === RULE_ID || ruleId === NO_RESULT_UNWRAP_RULE_ID,
  });

  beforeAll(async () => {
    // The first typed lint builds the TypeScript program. Build it here, not in the first test.
    await linter.lintText("", { filePath: import.meta.filename });
  }, TYPED_LINT_SETUP_TIMEOUT_MS);

  it("reports discarded TypeScript-wrapped Results but not returned values or casts of other types", async () => {
    // This existing file belongs to tsconfig.node.json. Keep production type information.
    const [result] = await linter.lintText(
      [
        'import { err, type Result } from "neverthrow";',
        'const operation = (): Result<unknown, string> => err("failed");',
        'err("failed") satisfies Result<unknown, string>;',
        'err("failed") as Result<unknown, string>;',
        "operation()!;",
        '<Result<unknown, string>>err("failed");',
        'export const run = () => { return err("failed") as Result<unknown, string>; };',
        'const read = () => "value";',
        "read() as unknown as Result<unknown, string>;",
      ].join("\n"),
      { filePath: import.meta.filename },
    );

    expect.assert(result != null);
    expect(result.fatalErrorCount).toBe(0);
    expect(result.messages).toMatchObject(
      [
        { ruleId: RULE_ID, line: 3 },
        { ruleId: RULE_ID, line: 4 },
        { ruleId: RULE_ID, line: 5 },
        { ruleId: RULE_ID, line: 6 },
      ].map((report) => ({
        ...report,
        severity: SEVERITY_LEVELS.Error,
      })),
    );
    expect(result.messages[0]?.message).toContain("result.isErr()");
  });

  it.each(resultCases)(
    "%s",
    async (...[_title, filePath, code, expectedReports]) => {
      const [result] = await linter.lintText(code, { filePath });

      expect.assert(result != null);
      expect(result.fatalErrorCount).toBe(0);
      expect(result.messages).toMatchObject(
        expectedReports.map((report) => ({
          ...report,
          severity: SEVERITY_LEVELS.Error,
        })),
      );
    },
  );
});
