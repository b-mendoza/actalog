import path from "node:path";

import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";
import * as z from "zod";

import { SEVERITY_LEVELS } from "./constants.ts";

const RESTRICTED_SYNTAX_RULE = "no-restricted-syntax";
const CONFIG_LOAD_TIMEOUT_MS = 30_000;
const SELECTOR_ORDER = new Intl.Collator("en");
const compareSelectors = (left: string, right: string) =>
  SELECTOR_ORDER.compare(left, right);

const INLINE_REPORT_MESSAGE =
  "context.report uses inline message text instead of a shared template. Add the template to meta.messages, then report with messageId and data so diagnostics stay consistent.";
const OBJECT_TYPE_MESSAGE =
  "This declaration defines a test-local object type. Export a schema-derived type beside its schema, such as `export type X = z.output<typeof xSchema>`, and import it into this test. Do not keep a parallel test-only object type.";
const MODULE_STATE_MESSAGE =
  "Concurrent server requests share this module-scope let or var state. Move request-local mutation into request scope. Put request dependencies in `appBindingsMiddleware` and read them with `getAppBindings()`. Use `const` only when no request changes the value or its contents. Do not move the mutation into a module-scope object or array.";
const WEB_SERVER_MESSAGE =
  "A webServer property makes Playwright start services. Remove webServer from defineConfig and start the frontend and backend before running the suite.";
const scopedSyntaxOptionsSchema = z
  .tuple([z.literal(SEVERITY_LEVELS.Error)])
  .rest(z.object({ selector: z.string().trim() }));
const scopedSyntaxConfigSchema = z.object({
  rules: z.object({ [RESTRICTED_SYNTAX_RULE]: scopedSyntaxOptionsSchema }),
});
const globalSelectors = [
  "ClassDeclaration, ClassExpression",
  "FunctionDeclaration[id.name=/^use(Mount|OnMount|Unmount|OnUnmount|DidMount|WillUnmount|EffectOnce|Once|Init|Initialize|FirstRender)([A-Z0-9_]|$)/], VariableDeclarator[id.type='Identifier'][id.name=/^use(Mount|OnMount|Unmount|OnUnmount|DidMount|WillUnmount|EffectOnce|Once|Init|Initialize|FirstRender)([A-Z0-9_]|$)/][init.type=/^(ArrowFunctionExpression|FunctionExpression)$/]",
  String.raw`ImportExpression[source.value=/^@tanstack\x2freact-query(?:\x2f|$)/], ImportExpression[source.type='TemplateLiteral'][source.expressions.length=0][source.quasis.0.value.cooked=/^@tanstack\x2freact-query(?:\x2f|$)/]`,
  String.raw`ImportExpression[source.value=/^zod\x2f/], ImportExpression[source.type='TemplateLiteral'][source.expressions.length=0][source.quasis.0.value.cooked=/^zod\x2f/]`,
  String.raw`ImportExpression[source.value=/^neverthrow(?:\x2f|$)/], ImportExpression[source.type='TemplateLiteral'][source.expressions.length=0][source.quasis.0.value.cooked=/^neverthrow(?:\x2f|$)/]`,
  "CallExpression[callee.type=/^(FunctionExpression|ArrowFunctionExpression)$/]",
];
const scopedSelectors = {
  playwrightWebServer: [
    "Property:matches([key.name='webServer'], [key.value='webServer'])",
  ],
  serverModuleState: [
    "Program > VariableDeclaration[kind=/^(let|var)$/], Program > ExportNamedDeclaration > VariableDeclaration[kind=/^(let|var)$/]",
  ],
  serverTryCatch: ['TryStatement[handler.type="CatchClause"]'],
  testObjectType: [
    "TSTypeAliasDeclaration[typeAnnotation.type='TSTypeLiteral'], TSInterfaceDeclaration",
  ],
  ruleContract: [
    "CallExpression[callee.object.name='context']:matches([callee.property.name='report'], [callee.property.value='report']) > ObjectExpression > Property:matches([key.name='message'], [key.value='message'])",
    "ExportDefaultDeclaration:not([declaration.type='CallExpression'][declaration.callee.name='defineRule'])",
  ],
  moduleFileName: ["Program"],
};
type SyntaxScope = keyof typeof scopedSelectors;
const scopeCases: ReadonlyArray<[filePath: string, scopes: SyntaxScope[]]> = [
  ["eslint.config.ts", []],
  ["src/start.ts", []],
  ["src/router.tsx", []],
  ["src/tests/setup-test-environment.ts", []],
  ["src/domains/a.mod.ts", []],
  ["src/domains/a.mod.tsx", []],
  ["src/domains/a.js", []],
  ["src/domains/a.mts", ["moduleFileName"]],
  ["src/domains/a.server.ts", ["moduleFileName", "serverTryCatch"]],
  ["src/domains/a.mod.server.tsx", ["moduleFileName", "serverModuleState"]],
  ["src/domains/a.mod.server.ts", ["serverModuleState", "serverTryCatch"]],
  [
    "src/shared/database/a.server.ts",
    ["moduleFileName", "serverModuleState", "serverTryCatch"],
  ],
  ["src/shared/database/a.server.tsx", ["moduleFileName", "serverModuleState"]],
  ["src/routes/api/a.ts", ["serverModuleState"]],
  ["src/routes/api/a.server.ts", ["serverModuleState", "serverTryCatch"]],
  ["src/routes/a.server.ts", ["serverTryCatch"]],
  ["src/shared/middlewares/a.mod.ts", ["serverModuleState"]],
  ["src/shared/middlewares/a.ts", ["moduleFileName", "serverModuleState"]],
  [
    "src/shared/middlewares/a.mod.server.test.ts",
    ["serverModuleState", "testObjectType"],
  ],
  [
    "src/shared/middlewares/a.test.ts",
    ["moduleFileName", "serverModuleState", "testObjectType"],
  ],
  ["src/domains/a.mod.server.test.ts", ["testObjectType"]],
  ["src/domains/a.mod.test.ts", ["testObjectType"]],
  ["src/domains/a.mod.test.tsx", ["testObjectType"]],
  ["src/domains/a.test.mts", ["moduleFileName", "testObjectType"]],
  ["src/routes/api/a.test.ts", ["serverModuleState", "testObjectType"]],
  ["e2e/a.test.ts", ["testObjectType"]],
  ["playwright.config.ts", ["playwrightWebServer"]],
  ["e2e/playwright.config.ts", ["playwrightWebServer"]],
  ["src/routes/playwright.config.ts", ["playwrightWebServer"]],
  [
    "src/routes/api/playwright.config.ts",
    ["playwrightWebServer", "serverModuleState"],
  ],
  [
    "src/domains/playwright.config.ts",
    ["playwrightWebServer", "moduleFileName"],
  ],
  [
    "src/shared/middlewares/playwright.config.ts",
    ["playwrightWebServer", "moduleFileName", "serverModuleState"],
  ],
  ["eslint-plugin-actalog/rules/a.ts", ["ruleContract"]],
  ["eslint-plugin-actalog/rules/a.test.ts", ["ruleContract", "testObjectType"]],
  [
    "eslint-plugin-actalog/rules/playwright.config.ts",
    ["playwrightWebServer", "ruleContract"],
  ],
  ["eslint-plugin-actalog/rules/nested/a.ts", []],
];

const replacementCases = [
  {
    name: "no-playwright-web-server",
    filePath: "playwright.config.ts",
    positive: `export const options = { webserver: "allowed" };`,
    negative: `export const identifier = { webServer: "identifier" };
export const computedLiteral = { ["webServer"]: "computed literal" };`,
    messages: [WEB_SERVER_MESSAGE, WEB_SERVER_MESSAGE],
  },
  {
    name: "no-server-module-state",
    filePath: "src/policy.mod.server.ts",
    positive: `export const state = { value: 0 };
export function run() {
  let local = 0;
  var other = 1;
  return ++local + other;
}`,
    negative: `let localLet = 0;
var localVar = 0;
export let exportedLet = 0;
export { localLet, localVar };`,
    messages: [
      MODULE_STATE_MESSAGE,
      MODULE_STATE_MESSAGE,
      MODULE_STATE_MESSAGE,
    ],
  },
  {
    name: "no-server-try-catch",
    filePath: "src/policy.mod.server.ts",
    positive: `export const result = Promise.resolve("ready").catch(() => "failed");
export function cleanup() {
  try {
  } finally {
  }
}`,
    negative: `export function guarded() {
  try {
  } catch {}
}`,
    messages: [
      "A server catch clause can treat programming errors as dependency failures. Await ResultAsync.fromPromise for the dependency call, check result.isErr(), then throw result.error at the tRPC boundary. Use try/finally without catch for cleanup.",
    ],
  },
  {
    name: "no-test-object-type",
    filePath: "eslint-config/policy.test.ts",
    positive: `import type { Payload } from "../support/test-object-schema.ts";

export const payload: Payload = { value: "ready" };
export type Handler = (input: string) => void;`,
    negative: `type Local = { value: string };
interface LocalInterface {
  value: string;
}
export type { Local, LocalInterface };`,
    messages: [OBJECT_TYPE_MESSAGE, OBJECT_TYPE_MESSAGE],
  },
  {
    name: "require-rule-contract",
    filePath: "eslint-plugin-actalog/rules/policy.ts",
    positive: `import { defineRule } from "../../define-rule.ts";
export default defineRule({
  create(context) {
    return {
      Program(node) {
        context.report({
          node,
          messageId: "valid",
          data: { message: "allowed" },
        });
      },
    };
  },
  meta: { messages: { valid: "{{message}}" } },
});
export function other(reporter: {
  report(options: { message: string }): void;
}) {
  reporter.report({ message: "allowed" });
}`,
    negative: `export function run(context: { report(options: { message: string }): void }) {
  context.report({ message: "inline" });
  context["report"]({ message: "inline string key" });
  context.report({ ["message"]: "inline computed literal" });
}
const wrapper = { defineRule: () => ({}) };
export default wrapper.defineRule();`,
    messages: [
      INLINE_REPORT_MESSAGE,
      INLINE_REPORT_MESSAGE,
      INLINE_REPORT_MESSAGE,
      "This default export does not show the defineRule call that checks the rule contract. Use export default defineRule({ meta, create }) so the export states that contract.",
    ],
  },
];

describe("scoped no-restricted-syntax options", () => {
  const linter = new ESLint({
    cwd: path.join(import.meta.dirname, ".."),
    overrideConfigFile: path.join(
      import.meta.dirname,
      "..",
      "eslint.config.ts",
    ),
    // Virtual paths need no TS project for syntax checks.
    overrideConfig: {
      languageOptions: { parserOptions: { projectService: false } },
    },
    ruleFilter: ({ ruleId }) => ruleId === RESTRICTED_SYNTAX_RULE,
  });

  beforeAll(async () => {
    await linter.calculateConfigForFile("eslint.config.ts");
  }, CONFIG_LOAD_TIMEOUT_MS);

  it.each(scopeCases)(
    "unites all syntax selectors in %s",
    async (filePath, scopes) => {
      const config = scopedSyntaxConfigSchema.parse(
        await linter.calculateConfigForFile(filePath),
      );
      const [, ...restrictions] = config.rules[RESTRICTED_SYNTAX_RULE];

      expect(
        restrictions.map(({ selector }) => selector).toSorted(compareSelectors),
      ).toEqual(
        [
          ...globalSelectors,
          ...scopes.flatMap((scope) => scopedSelectors[scope]),
        ].toSorted(compareSelectors),
      );
    },
  );

  it.each(replacementCases)(
    "preserves accepted and rejected syntax for $name",
    async ({ filePath, positive, negative, messages }) => {
      const [accepted] = await linter.lintText(positive, { filePath });
      const [rejected] = await linter.lintText(negative, { filePath });

      expect.assert(accepted != null && rejected != null);
      expect(accepted.messages).toEqual([]);
      expect(
        rejected.messages.map(({ ruleId, message }) => ({ ruleId, message })),
      ).toEqual(
        messages.map((message) => ({
          ruleId: RESTRICTED_SYNTAX_RULE,
          message,
        })),
      );
    },
  );
});
