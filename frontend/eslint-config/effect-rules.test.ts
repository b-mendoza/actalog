import path from "node:path";

import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

import { SEVERITY_LEVELS } from "./constants.ts";
import { CONFIG_LOAD_TIMEOUT_MS, createSyntaxLinter } from "./syntax-linter.ts";

const TYPED_LINT_SETUP_TIMEOUT_MS = 30_000;
const NO_DISCARDED_EFFECT = "actalog/no-discarded-effect-program";
const NO_SWALLOWED_FAILURE = "actalog/no-swallowed-effect-failure";
const NO_RUNTIME_ESCAPE = "actalog/no-effect-runtime-escape";
const REQUIRE_DESCRIPTION =
  "@eslint-community/eslint-comments/require-description";
const NO_RESTRICTED_IMPORTS = "no-restricted-imports";
const NO_RESTRICTED_SYNTAX = "no-restricted-syntax";

const SERVER_MODULE_PATH = "src/policy.mod.server.ts";
const SERVER_TEST_PATH = "src/policy.mod.server.test.ts";
const BROWSER_MODULE_PATH = "src/policy.mod.ts";
const SCRIPT_PATH = "scripts/write-oxlintrc.ts";

const EFFECT_RULE_LIST = [
  NO_DISCARDED_EFFECT,
  NO_SWALLOWED_FAILURE,
  NO_RUNTIME_ESCAPE,
  REQUIRE_DESCRIPTION,
] as const;

const EFFECT_RULE_IDS = new Set<string>(EFFECT_RULE_LIST);
const SYNTAX_RULE_IDS = new Set<string>([
  ...EFFECT_RULE_LIST,
  NO_RESTRICTED_IMPORTS,
  NO_RESTRICTED_SYNTAX,
]);

const DEFAULT_PROJECT_PATHS = [
  SERVER_MODULE_PATH,
  SERVER_TEST_PATH,
  BROWSER_MODULE_PATH,
];

describe("Effect policy after the Oxlint bridge", () => {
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
            allowDefaultProject: DEFAULT_PROJECT_PATHS,
            defaultProject: "tsconfig.node.json",
          },
        },
      },
    },
    ruleFilter: ({ ruleId }) => EFFECT_RULE_IDS.has(ruleId),
  });

  const syntaxLinter = createSyntaxLinter(SYNTAX_RULE_IDS);

  beforeAll(async () => {
    // Build the TypeScript program once before the typed lint assertions run.
    await linter.lintText("", { filePath: SCRIPT_PATH });
    await syntaxLinter.calculateConfigForFile(SERVER_MODULE_PATH);
  }, TYPED_LINT_SETUP_TIMEOUT_MS);

  it("reports discarded Effects through wrappers and ignores handled or non-Effect expressions", async () => {
    const [result] = await linter.lintText(
      [
        'import * as E from "effect/Effect";',
        'import * as Effect from "effect/Effect";',
        "const program = Effect.succeed(1);",
        "const load = () => Effect.succeed(2);",
        "Effect.succeed(1);",
        "void E.fail('err');",
        "export const run = async () => {",
        "  await load();",
        "  await (program as unknown);",
        "  (await program) as unknown;",
        "  void (await (program as unknown));",
        "  await Promise.resolve(1);",
        "};",
        "program satisfies unknown;",
        "program!;",
        "<unknown>program;",
        "export const returned = () => Effect.succeed(1) as Effect.Effect<number>;",
        "export const assigned = () => { let p = Effect.succeed(1); p = Effect.succeed(2); return p; };",
        "export const yielded = Effect.gen(function* () { yield* Effect.succeed(1); });",
        'const fake = () => ({ "~effect/Effect": {} });',
        "fake();",
        'const read = () => "value";',
        "read() as unknown as Effect.Effect<number>;",
      ].join("\n"),
      { filePath: SERVER_MODULE_PATH },
    );

    expect.assert(result != null);
    expect(result.fatalErrorCount).toBe(0);
    expect(result.messages).toMatchObject(
      [
        {
          ruleId: NO_DISCARDED_EFFECT,
          line: 5,
          message:
            "`Effect.succeed(1)` discards a lazy Effect, so this operation never runs. Use `yield* Effect.succeed(1)` inside Effect.gen, return the program, or pass it to runtime.run at the server boundary. Neither await nor void executes it.",
        },
        { ruleId: NO_DISCARDED_EFFECT, line: 6 },
        { ruleId: NO_DISCARDED_EFFECT, line: 8 },
        { ruleId: NO_DISCARDED_EFFECT, line: 9 },
        { ruleId: NO_DISCARDED_EFFECT, line: 10 },
        { ruleId: NO_DISCARDED_EFFECT, line: 11 },
        { ruleId: NO_DISCARDED_EFFECT, line: 14 },
        { ruleId: NO_DISCARDED_EFFECT, line: 15 },
        { ruleId: NO_DISCARDED_EFFECT, line: 16 },
      ].map((report) => ({ ...report, severity: SEVERITY_LEVELS.Error })),
    );
  });

  it.each([
    ["server tests", SERVER_TEST_PATH],
    ["typed scripts", SCRIPT_PATH],
  ])("checks discarded Effects in %s", async (...[_label, filePath]) => {
    const [result] = await linter.lintText(
      [
        'import * as Effect from "effect/Effect";',
        "Effect.succeed(1);",
        "export const kept = Effect.succeed(2);",
      ].join("\n"),
      { filePath },
    );

    expect.assert(result != null);
    expect(result.fatalErrorCount).toBe(0);
    expect(result.messages).toMatchObject([
      {
        ruleId: NO_DISCARDED_EFFECT,
        line: 2,
        severity: SEVERITY_LEVELS.Error,
      },
    ]);
  });

  it("does not enable discarded-program checks in browser code or without a program", async () => {
    const code = [
      'import * as Effect from "effect/Effect";',
      "Effect.succeed(1);",
    ].join("\n");

    const [browserResult] = await linter.lintText(code, {
      filePath: BROWSER_MODULE_PATH,
    });
    const [noProgramResult] = await syntaxLinter.lintText(code, {
      filePath: SERVER_MODULE_PATH,
    });

    expect.assert(browserResult != null);
    expect(browserResult.messages).toEqual([]);
    expect.assert(noProgramResult != null);
    expect(
      noProgramResult.messages.filter(
        (message) => message.ruleId === NO_DISCARDED_EFFECT,
      ),
    ).toEqual([]);
  });

  it(
    "enforces Effect namespace, dynamic, and boundary diagnostics in syntax mode",
    async () => {
      const [browserResult] = await syntaxLinter.lintText(
        [
          'import * as Schema from "effect/Schema";',
          'import type * as SchemaType from "effect/Schema";',
          'import * as Effect from "effect/Effect";',
          'import { Schema as NamedSchema } from "effect/Schema";',
          'import * as Root from "effect";',
          'export const load = () => import("effect/Schema");',
          "export type T = SchemaType.Schema<string>;",
          "export const s = Schema.String;",
          "export { Effect, NamedSchema, Root };",
        ].join("\n"),
        { filePath: BROWSER_MODULE_PATH },
      );

      expect.assert(browserResult != null);
      expect(browserResult.fatalErrorCount).toBe(0);
      expect(browserResult.messages).toMatchObject([
        {
          ruleId: NO_RESTRICTED_IMPORTS,
          line: 3,
          message:
            "'effect/Effect' import is restricted from being used by a pattern. Only effect/Schema is available to application browser code. Move the Effect program, HTTP client or telemetry into a .mod.server.ts file and call it through a server function.",
        },
        {
          ruleId: NO_RESTRICTED_SYNTAX,
          line: 4,
          message:
            'Effect modules require namespace imports from their subpaths. Replace this import with `import * as Schema from "effect/Schema"` for schemas or `import * as Effect from "effect/Effect"` for programs. Do not import the package root or re-export its modules.',
        },
        {
          ruleId: NO_RESTRICTED_IMPORTS,
          line: 5,
          message:
            '\'effect\' import is restricted from being used by a pattern. Effect modules require namespace imports from their subpaths. Replace this import with `import * as Schema from "effect/Schema"` for schemas or `import * as Effect from "effect/Effect"` for programs. Do not import the package root or re-export its modules.',
        },
        {
          ruleId: NO_RESTRICTED_SYNTAX,
          line: 6,
          message:
            'A dynamic Effect import hides the module boundary. Use a static namespace import such as `import * as Schema from "effect/Schema"` in the owning module.',
        },
      ]);
    },
    CONFIG_LOAD_TIMEOUT_MS,
  );

  it(
    "allows dynamic Zod root imports in tooling while rejecting Zod subpaths and dynamic Effect imports",
    async () => {
      const [toolingResult] = await syntaxLinter.lintText(
        [
          'export const loadZod = () => import("zod");',
          'export const loadZodSubpath = () => import("zod/v4");',
          'export const loadEffect = () => import("effect/Effect");',
        ].join("\n"),
        { filePath: SCRIPT_PATH },
      );

      expect.assert(toolingResult != null);
      expect(toolingResult.fatalErrorCount).toBe(0);
      expect(toolingResult.messages).toMatchObject([
        {
          ruleId: NO_RESTRICTED_SYNTAX,
          line: 2,
          message:
            'Tooling uses the Zod package root. Replace this subpath with `import * as z from "zod"`.',
        },
        {
          ruleId: NO_RESTRICTED_SYNTAX,
          line: 3,
          message:
            'A dynamic Effect import hides the module boundary. Use a static namespace import such as `import * as Schema from "effect/Schema"` in the owning module.',
        },
      ]);
    },
    CONFIG_LOAD_TIMEOUT_MS,
  );
});
