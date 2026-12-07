import path from "node:path";

import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

import { SEVERITY_LEVELS } from "./constants.ts";

const NO_DIAGNOSTICS = 0;
const ONE_DIAGNOSTIC = 1;
const TYPED_LINT_SETUP_TIMEOUT_MS = 30_000;
const RULE_ID = "neverthrow/must-use-result";
const NO_RESULT_UNWRAP_RULE_ID = "actalog/no-result-unwrap";
const JAVASCRIPT_SCRIPT_PATH = "scripts/check-result.mjs";

type ResultCase = readonly [name: string, code: string, count: number];

const cases: readonly ResultCase[] = [
  [
    "a bare discarded err call",
    'import { err } from "neverthrow"; err("failed");',
    ONE_DIAGNOSTIC,
  ],
  [
    "a discarded err call under satisfies",
    'import { err, type Result } from "neverthrow"; err("failed") satisfies Result<unknown, string>;',
    ONE_DIAGNOSTIC,
  ],
  [
    "a discarded err call under as",
    'import { err, type Result } from "neverthrow"; err("failed") as Result<unknown, string>;',
    ONE_DIAGNOSTIC,
  ],
  [
    "a discarded user-function result under a non-null assertion",
    'import { err, type Result } from "neverthrow"; const operation = (): Result<unknown, string> => err("failed"); operation()!;',
    ONE_DIAGNOSTIC,
  ],
  [
    "a discarded err call under an angle-bracket assertion",
    'import { err, type Result } from "neverthrow"; <Result<unknown, string>>err("failed");',
    ONE_DIAGNOSTIC,
  ],
  [
    "a discarded ResultAsync under void and satisfies",
    'import { errAsync } from "neverthrow"; void (errAsync("failed") satisfies PromiseLike<unknown>);',
    ONE_DIAGNOSTIC,
  ],
  [
    "a bare discarded ResultAsync under void",
    'import { errAsync } from "neverthrow"; void errAsync("failed");',
    ONE_DIAGNOSTIC,
  ],
  [
    "a wrapped non-Result under void",
    'void (Promise.resolve("value") satisfies PromiseLike<unknown>);',
    NO_DIAGNOSTICS,
  ],
  [
    "a checked ResultAsync under satisfies",
    'import { errAsync } from "neverthrow"; export const run = async () => { const result = await (errAsync("failed") satisfies PromiseLike<unknown>); if (result.isErr()) { throw result.error; } return result.value; };',
    NO_DIAGNOSTICS,
  ],
  [
    "a discarded awaited call under as",
    'import { errAsync } from "neverthrow"; export const run = async () => { (await errAsync("failed")) as unknown; };',
    ONE_DIAGNOSTIC,
  ],
  [
    "an awaited wrapped ResultAsync that the plugin already reports",
    'import { errAsync, type ResultAsync } from "neverthrow"; export const run = async () => { await (errAsync("failed") as ResultAsync<unknown, string>); };',
    ONE_DIAGNOSTIC,
  ],
  [
    "a wrapped call chain that the plugin already reports",
    'import { err } from "neverthrow"; err("failed").mapErr((text) => text) as unknown;',
    ONE_DIAGNOSTIC,
  ],
  [
    "an awaited wrapped ResultAsync with its type hidden",
    'import { errAsync } from "neverthrow"; export const run = async () => { await (errAsync("failed") as unknown); };',
    ONE_DIAGNOSTIC,
  ],
  [
    "a checked wrapped result",
    'import { err, type Result } from "neverthrow"; const result = err("failed") as Result<unknown, string>; if (result.isErr()) { throw result.error; }',
    NO_DIAGNOSTICS,
  ],
  [
    "a returned wrapped result",
    'import { err, type Result } from "neverthrow"; export const run = () => { return err("failed") as Result<unknown, string>; };',
    NO_DIAGNOSTICS,
  ],
  [
    "a wrapped non-Result asserted as a Result",
    'import type { Result } from "neverthrow"; const operation = () => "value"; operation() as unknown as Result<unknown, string>;',
    NO_DIAGNOSTICS,
  ],
  [
    "a discarded isErr call",
    'import { ok } from "neverthrow"; ok("value").isErr();',
    ONE_DIAGNOSTIC,
  ],
  [
    "a discarded async isErr call",
    'import { ResultAsync } from "neverthrow"; const load = () => Promise.resolve("value"); void ResultAsync.fromSafePromise(load()).then((result) => result.isErr());',
    ONE_DIAGNOSTIC,
  ],
  [
    "a discarded ResultAsync",
    'import { ResultAsync } from "neverthrow"; ResultAsync.fromPromise(Promise.resolve("value"), (cause: unknown) => new Error(String(cause)));',
    ONE_DIAGNOSTIC,
  ],
  [
    "a stored but unchecked awaited result",
    'import { ResultAsync } from "neverthrow"; export const run = async () => { const result = await ResultAsync.fromPromise(Promise.resolve("value"), (cause: unknown) => new Error(String(cause))); };',
    ONE_DIAGNOSTIC,
  ],
  [
    "a discarded user-function result",
    'import { ok } from "neverthrow"; const operation = () => ok("value"); operation();',
    ONE_DIAGNOSTIC,
  ],
  [
    "the project isErr guard",
    'import { ResultAsync } from "neverthrow"; export const run = async () => { const result = await ResultAsync.fromPromise(Promise.resolve("value"), (cause: unknown) => new Error(String(cause))); if (result.isErr()) { throw result.error; } return result.value; };',
    NO_DIAGNOSTICS,
  ],
];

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

  it.each(cases)("checks %s", async (...[_name, code, count]: ResultCase) => {
    // This existing file belongs to tsconfig.node.json. Keep production type information.
    const [result] = await linter.lintText(code, {
      filePath: import.meta.filename,
    });

    expect.assert(result != null);
    expect(result.messages).toHaveLength(count);
    expect(result.messages.map(({ ruleId }) => ruleId)).toEqual(
      Array.from({ length: count }, () => RULE_ID),
    );
    expect(
      result.messages.every(
        ({ severity }) => severity === SEVERITY_LEVELS.Error,
      ),
    ).toBe(true);
    expect(
      result.messages.every(({ message }) =>
        message.includes("if (result.isErr()) { throw result.error; }"),
      ),
    ).toBe(true);
  });

  it("reports only the discarded result in a JavaScript script", async () => {
    const [result] = await linter.lintText(
      `import { err } from "neverthrow";
err("discarded");
const checked = err("checked");
if (checked.isErr()) { throw checked.error; }`,
      { filePath: JAVASCRIPT_SCRIPT_PATH },
    );

    expect.assert(result != null);
    expect(result.messages).toMatchObject([
      { ruleId: RULE_ID, severity: SEVERITY_LEVELS.Error, line: 2 },
    ]);
  });

  it("rejects a result unwrap with the real ESLint configuration", async () => {
    const [result] = await linter.lintText(
      'import { okAsync } from "neverthrow"; export const run = () => okAsync("value").unwrapOr("");',
      { filePath: import.meta.filename },
    );

    expect.assert(result != null);
    expect(result.messages).toMatchObject([
      { ruleId: NO_RESULT_UNWRAP_RULE_ID, severity: SEVERITY_LEVELS.Error },
    ]);
  });
});
