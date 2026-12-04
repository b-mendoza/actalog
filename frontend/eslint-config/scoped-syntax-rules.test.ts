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
  ["src/domains/a.mts", []],
  ["src/domains/a.server.ts", []],
  ["src/domains/a.mod.server.tsx", []],
  ["src/domains/a.mod.server.ts", []],
  ["src/shared/database/a.server.ts", []],
  ["src/shared/database/a.server.tsx", []],
  ["src/routes/api/a.ts", []],
  ["src/routes/api/a.server.ts", []],
  ["src/routes/a.server.ts", []],
  ["src/shared/middlewares/a.mod.ts", []],
  ["src/shared/middlewares/a.ts", []],
  ["src/shared/middlewares/a.mod.server.test.ts", []],
  ["src/shared/middlewares/a.test.ts", []],
  ["src/domains/a.mod.server.test.ts", []],
  ["src/domains/a.mod.test.ts", []],
  ["src/domains/a.mod.test.tsx", []],
  ["src/domains/a.test.mts", []],
  ["src/routes/api/a.test.ts", []],
  ["e2e/a.test.ts", []],
  ["playwright.config.ts", ["playwrightWebServer"]],
  ["e2e/playwright.config.ts", ["playwrightWebServer"]],
  ["src/routes/playwright.config.ts", ["playwrightWebServer"]],
  ["src/routes/api/playwright.config.ts", ["playwrightWebServer"]],
  ["src/domains/playwright.config.ts", ["playwrightWebServer"]],
  ["src/shared/middlewares/playwright.config.ts", ["playwrightWebServer"]],
  ["eslint-plugin-actalog/rules/a.ts", []],
  ["eslint-plugin-actalog/rules/a.test.ts", []],
  ["eslint-plugin-actalog/rules/playwright.config.ts", ["playwrightWebServer"]],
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
