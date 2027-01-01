import { beforeAll, describe, expect, it } from "vitest";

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
const BROWSER_MODULE_PATH = "src/policy.mod.ts";
const SCRIPT_PATH = "scripts/write-oxlintrc.ts";

const EFFECT_RULE_LIST = [
  NO_DISCARDED_EFFECT,
  NO_SWALLOWED_FAILURE,
  NO_RUNTIME_ESCAPE,
  REQUIRE_DESCRIPTION,
] as const;

const SYNTAX_RULE_IDS = new Set<string>([
  ...EFFECT_RULE_LIST,
  NO_RESTRICTED_IMPORTS,
  NO_RESTRICTED_SYNTAX,
]);

describe("Effect policy after the Oxlint bridge", () => {
  const syntaxLinter = createSyntaxLinter(SYNTAX_RULE_IDS);

  beforeAll(async () => {
    await syntaxLinter.calculateConfigForFile(SERVER_MODULE_PATH);
  }, TYPED_LINT_SETUP_TIMEOUT_MS);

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
