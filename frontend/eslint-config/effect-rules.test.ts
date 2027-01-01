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
const REQUEST_RUNTIME_PATH =
  "src/shared/libs/effect/request-runtime.mod.server.ts";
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

const SWALLOWED_START_LINE = 15;
const SWALLOWED_END_LINE = 26;
const RUNTIME_START_LINE = 12;
const RUNTIME_END_LINE = 25;

const lineReports = (ruleId: string, start: number, end: number) =>
  Array.from({ length: end - start + 1 }, (_item, offset) => ({
    ruleId,
    line: start + offset,
  }));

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

  it("reports swallowed failures in production server files and accepts recovery or unrelated objects", async () => {
    const [result] = await linter.lintText(
      [
        'import * as E from "effect/Effect";',
        'import * as Effect from "effect/Effect";',
        'import { pipe } from "effect/Function";',
        'const program = Effect.fail({ _tag: "Transient" as const });',
        "const drop = Effect.ignore;",
        "const note = (_value: unknown) => {};",
        "const Fake = { ignore: (x: unknown) => x, catch: (x: unknown, _f: () => unknown) => x, void: {} };",
        "export const results = [",
        "  Effect.ignore(program),",
        "  program.pipe(Effect.ignore()),",
        "  program.pipe(Effect.ignore),",
        "  program.pipe(Effect.orDie),",
        "  pipe(program, Effect.ignoreCause),",
        "  program.pipe(drop),",
        "  E.ignoreCause(program),",
        "  Effect.orDie(program),",
        '  Effect.orElseSucceed(program, () => "fallback"),',
        "  Effect.option(program),",
        "  program.pipe(Effect.eventually),",
        "  Effect.catch(program, () => Effect.void),",
        "  program.pipe(Effect.catch(() => E.succeed(null))),",
        "  Effect.catchCause(program, () => E.void),",
        "  program.pipe(Effect.catchCause(() => Effect.succeed(1))),",
        "  Effect.catchEager(program, () => Effect.void),",
        "  Effect.catch(program, (error) => { note(error); return Effect.void; }),",
        "  Effect.catch(program, function () { return Effect.succeed(1); }),",
        "  Effect.catch(program, (error) => { if (error._tag === 'Transient') { return Effect.fail(error); } return Effect.void; }),",
        "  Effect.result(program),",
        "  Effect.exit(program),",
        '  program.pipe(Effect.mapError((cause) => ({ _tag: "Mapped" as const, cause }))),',
        '  program.pipe(Effect.catchTag("Transient", () => Effect.succeed(1))),',
        "  Fake.ignore(program),",
        "  Fake.catch(program, () => Fake.void),",
        "];",
      ].join("\n"),
      { filePath: SERVER_MODULE_PATH },
    );

    expect.assert(result != null);
    expect(result.fatalErrorCount).toBe(0);
    expect(result.messages).toMatchObject(
      [
        {
          ruleId: NO_SWALLOWED_FAILURE,
          line: 9,
          message:
            "`Effect.ignore` hides a typed failure or turns it into a defect. Preserve it with Effect.mapError or Effect.fail, recover explicitly with Effect.catchTag, and map the final failure in runtime.run.",
        },
        { ruleId: NO_SWALLOWED_FAILURE, line: 10 },
        {
          ruleId: NO_SWALLOWED_FAILURE,
          line: 11,
          message:
            "`Effect.ignore` hides a typed failure or turns it into a defect. Preserve it with Effect.mapError or Effect.fail, recover explicitly with Effect.catchTag, and map the final failure in runtime.run.",
        },
        { ruleId: NO_SWALLOWED_FAILURE, line: 12 },
        { ruleId: NO_SWALLOWED_FAILURE, line: 13 },
        {
          ruleId: NO_SWALLOWED_FAILURE,
          line: 14,
          message:
            "`drop` hides a typed failure or turns it into a defect. Preserve it with Effect.mapError or Effect.fail, recover explicitly with Effect.catchTag, and map the final failure in runtime.run.",
        },
        ...lineReports(
          NO_SWALLOWED_FAILURE,
          SWALLOWED_START_LINE,
          SWALLOWED_END_LINE,
        ),
      ].map((report) => ({ ...report, severity: SEVERITY_LEVELS.Error })),
    );
  });

  it("reports runtime escapes in production server files and exempts request-runtime, tests, and scripts", async () => {
    const code = [
      'import * as Context from "effect/Context";',
      'import * as E from "effect/Effect";',
      'import * as Effect from "effect/Effect";',
      "const program = Effect.succeed(1);",
      "const programs = [program];",
      "const services = Context.empty();",
      "const alias = E;",
      "const runAlias = E.runSync;",
      "const Fake = { runPromise: (value: unknown) => Promise.resolve(value) };",
      "export const runs = () => [",
      "  Effect.runPromise(program),",
      "  Effect.runPromiseExit(program),",
      "  Effect.runSync(program),",
      "  Effect.runSyncExit(program),",
      "  Effect.runFork(program),",
      "  Effect.runCallback(program),",
      "  Effect.forkDetach(program),",
      "  Effect.runForkWith(services)(program),",
      "  Effect.runCallbackWith(services)(program),",
      "  Effect.runPromiseWith(services)(program),",
      "  Effect.runPromiseExitWith(services)(program),",
      "  Effect.runSyncWith(services)(program),",
      "  Effect.runSyncExitWith(services)(program),",
      "  programs.map(Effect.runPromise),",
      "  Promise.resolve(program).then(Effect.runPromise),",
      "  programs.map(runAlias),",
      "  alias.runPromise(program),",
      "  Fake.runPromise(program),",
      "];",
    ].join("\n");

    const [serverResult] = await linter.lintText(code, {
      filePath: SERVER_MODULE_PATH,
    });
    const [runtimeResult] = await linter.lintText(code, {
      filePath: REQUEST_RUNTIME_PATH,
    });
    const [serverTestResult] = await linter.lintText(code, {
      filePath: SERVER_TEST_PATH,
    });
    const [scriptResult] = await linter.lintText(code, {
      filePath: SCRIPT_PATH,
    });

    expect.assert(serverResult != null);
    expect(serverResult.fatalErrorCount).toBe(0);
    expect(serverResult.messages).toMatchObject(
      [
        {
          ruleId: NO_RUNTIME_ESCAPE,
          line: 11,
          message:
            "`Effect.runPromise` bypasses request cancellation, correlation and safe diagnostics. Return the program or yield* it inside Effect.gen; at a server boundary use runtime.run(operation, program).",
        },
        ...lineReports(NO_RUNTIME_ESCAPE, RUNTIME_START_LINE, RUNTIME_END_LINE),
        {
          ruleId: NO_RUNTIME_ESCAPE,
          line: 26,
          message:
            "`runAlias` bypasses request cancellation, correlation and safe diagnostics. Return the program or yield* it inside Effect.gen; at a server boundary use runtime.run(operation, program).",
        },
        { ruleId: NO_RUNTIME_ESCAPE, line: 27 },
      ].map((report) => ({ ...report, severity: SEVERITY_LEVELS.Error })),
    );

    expect.assert(runtimeResult != null);
    expect(runtimeResult.messages).toEqual([]);
    expect.assert(serverTestResult != null);
    expect(serverTestResult.messages).toEqual([]);
    expect.assert(scriptResult != null);
    expect(scriptResult.messages).toEqual([]);
  });

  it("does not enable swallowed-failure checks in server tests or scripts", async () => {
    const code = [
      'import * as Effect from "effect/Effect";',
      "export const ignored = Effect.ignore(Effect.succeed(1));",
    ].join("\n");

    const [testResult] = await linter.lintText(code, {
      filePath: SERVER_TEST_PATH,
    });
    const [scriptResult] = await linter.lintText(code, {
      filePath: SCRIPT_PATH,
    });

    expect.assert(testResult != null);
    expect(testResult.messages).toEqual([]);
    expect.assert(scriptResult != null);
    expect(scriptResult.messages).toEqual([]);
  });

  it("isolates waivers per Effect rule ID and requires a waiver reason", async () => {
    const [isolatedResult] = await linter.lintText(
      [
        'import * as Effect from "effect/Effect";',
        "const program = Effect.succeed(1);",
        `// eslint-disable-next-line ${NO_SWALLOWED_FAILURE} -- Test single-rule waiver isolation.`,
        "export const escaped = () => Effect.runPromise(Effect.ignore(program));",
      ].join("\n"),
      { filePath: SERVER_MODULE_PATH },
    );
    const [missingReasonResult] = await linter.lintText(
      [
        'import * as Effect from "effect/Effect";',
        `// eslint-disable-next-line ${NO_RUNTIME_ESCAPE}`,
        "export const escaped = () => Effect.runPromise(Effect.succeed(1));",
      ].join("\n"),
      { filePath: SERVER_MODULE_PATH },
    );

    expect.assert(isolatedResult != null);
    expect(isolatedResult.fatalErrorCount).toBe(0);
    expect(isolatedResult.suppressedMessages).toMatchObject([
      { ruleId: NO_SWALLOWED_FAILURE, line: 4 },
    ]);
    expect(isolatedResult.messages).toMatchObject([
      {
        ruleId: NO_RUNTIME_ESCAPE,
        line: 4,
        severity: SEVERITY_LEVELS.Error,
      },
    ]);

    expect.assert(missingReasonResult != null);
    expect(missingReasonResult.messages).toMatchObject([
      {
        ruleId: REQUIRE_DESCRIPTION,
        line: 2,
        severity: SEVERITY_LEVELS.Error,
      },
    ]);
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
