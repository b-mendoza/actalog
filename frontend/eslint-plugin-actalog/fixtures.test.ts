import { existsSync, statSync } from "node:fs";
import path from "node:path";

import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { beforeAll, expect, it } from "vitest";

import { fixtureCases } from "./fixture-cases.ts";
import actalog from "./index.ts";

const TYPED_LINT_SETUP_TIMEOUT_MS = 30_000;
const FILE_ORDER = new Intl.Collator("en");
const frontendDirectory = path.join(import.meta.dirname, "..");

// The file-name rule reports every file in scope. Test it with the real config.
const fixtureRuleIds = Object.keys(actalog.rules).filter(
  (ruleId) => ruleId !== "require-module-file-name",
);
const rules = Object.fromEntries(
  fixtureRuleIds.map((ruleId) => [`actalog/${ruleId}`, "error"] as const),
);

const lintOptions: ESLint.Options = {
  overrideConfigFile: true,
  overrideConfig: [
    {
      files: ["**/*.{ts,tsx}"],
      languageOptions: {
        parser: tseslint.parser,
        parserOptions: {
          projectService: true,
          tsconfigRootDir: frontendDirectory,
        },
      },
      plugins: {
        // @ts-expect-error TS2322: The @typescript-eslint/utils rule context has members that the ESLint 10 rule context lacks, such as parserOptions and getAncestors.
        actalog,
      },
      rules,
    },
  ],
};

const placementLocations: Record<
  string,
  ReadonlyArray<{
    line: number;
    column: number;
    endLine?: number;
    endColumn: number;
  }>
> = {
  "no-function-scope-static-literal.ts": [
    { line: 8, column: 16, endColumn: 19 },
    { line: 12, column: 10, endColumn: 20 },
    { line: 14, column: 30, endColumn: 33 },
    { line: 15, column: 56, endColumn: 69 },
    { line: 16, column: 43, endColumn: 54 },
    { line: 17, column: 42, endColumn: 45 },
    { line: 18, column: 44, endColumn: 47 },
    { line: 19, column: 33, endColumn: 38 },
    { line: 20, column: 35, endColumn: 49 },
    { line: 21, column: 32, endColumn: 63 },
    { line: 22, column: 29, endColumn: 48 },
    { line: 23, column: 36, endColumn: 44 },
    { line: 25, column: 16, endColumn: 19 },
    { line: 31, column: 12, endColumn: 15 },
    { line: 34, column: 29, endColumn: 45 },
    { line: 36, column: 9, endColumn: 12 },
    { line: 39, column: 10, endColumn: 58 },
    { line: 42, column: 32, endLine: 44, endColumn: 2 },
  ],
  "no-function-scope-static-literal-jsx.tsx": [
    { line: 1, column: 42, endColumn: 58 },
    { line: 2, column: 31, endColumn: 41 },
  ],
  "no-function-scope-static-literal-defaults.ts": [
    { line: 3, column: 34, endColumn: 37 },
    { line: 4, column: 37, endColumn: 53 },
    { line: 5, column: 45, endColumn: 61 },
  ],
  "no-function-scope-static-literal-nesting.ts": [
    { line: 1, column: 51, endColumn: 57 },
    { line: 2, column: 29, endColumn: 46 },
  ],
};

it.each(Object.entries(placementLocations))(
  "reports the static literal ranges in %s",
  async (fixtureFile, expectedLocations) => {
    const linter = new ESLint({ ...lintOptions, cwd: frontendDirectory });
    const results = await linter.lintFiles(
      path.join(import.meta.dirname, "fixtures", "negative", fixtureFile),
    );
    const locations = results
      .flatMap((result) => result.messages)
      .filter(
        (message) =>
          message.ruleId === "actalog/no-function-scope-static-literal",
      )
      .map(({ line, column, endLine, endColumn }) => [
        line,
        column,
        endLine,
        endColumn,
      ]);
    expect(locations).toEqual(
      expectedLocations.map(({ line, column, endLine = line, endColumn }) => [
        line,
        column,
        endLine,
        endColumn,
      ]),
    );
  },
);

beforeAll(async () => {
  const linter = new ESLint({ ...lintOptions, cwd: frontendDirectory });
  // Build the TypeScript program before the first test starts.
  await linter.lintFiles(import.meta.filename);
}, TYPED_LINT_SETUP_TIMEOUT_MS);

it("covers every rule except the file-name policy with positive and negative fixtures", () => {
  const registeredRules = fixtureRuleIds.toSorted((left, right) =>
    FILE_ORDER.compare(left, right),
  );
  const coveredRules = [
    ...new Set(
      fixtureCases
        .filter(([, fixtureFile, expectedMessages]) => {
          const positivePath = path.join(
            import.meta.dirname,
            "fixtures",
            "positive",
            fixtureFile,
          );
          return expectedMessages.length > 0 && existsSync(positivePath);
        })
        .map(([ruleId]) => ruleId),
    ),
  ].toSorted((left, right) => FILE_ORDER.compare(left, right));

  expect(coveredRules).toEqual(registeredRules);
});

it("lints JavaScript files with the default parser without fatal errors", async () => {
  const linter = new ESLint({
    cwd: frontendDirectory,
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: ["**/*.js"],
        languageOptions: {
          parserOptions: {
            ecmaFeatures: { jsx: true },
          },
        },
        plugins: {
          // @ts-expect-error TS2322: The @typescript-eslint/utils rule context has members that the ESLint 10 rule context lacks, such as parserOptions and getAncestors.
          actalog,
        },
        rules,
      },
    ],
  });
  const [result] = await linter.lintText(
    [
      'import { createStart } from "./bridge.js";',
      'import { vi } from "vitest";',
      "createStart(() => ({}));",
      "const handler = vi.fn();",
      "handler.mock.calls[0]?.[0].request.json();",
      'page.route("/api", () => undefined);',
      "page.waitForTimeout(500);",
      "export const view = () => <Provider client={cache} />;",
    ].join("\n"),
    { filePath: "default-parser-check.test.js" },
  );

  expect.assert(result != null);
  expect(result.messages.filter((message) => message.fatal === true)).toEqual(
    [],
  );
  expect(result.messages.map((message) => message.ruleId)).toContain(
    "actalog/no-e2e-network-mock",
  );
});

it("reports network mocking with the TypeScript parser and no program", async () => {
  const linter = new ESLint({
    cwd: frontendDirectory,
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: ["e2e/**/*.ts"],
        languageOptions: { parser: tseslint.parser },
        plugins: {
          // @ts-expect-error TS2322: The @typescript-eslint/utils rule context has members that the ESLint 10 rule context lacks, such as parserOptions and getAncestors.
          actalog,
        },
        rules: { "actalog/no-e2e-network-mock": "error" },
      },
    ],
  });
  const [result] = await linter.lintText(
    'page.route("/api", () => undefined);',
    {
      filePath: "e2e/parser-without-program.test.ts",
    },
  );

  expect.assert(result != null);
  expect(result.fatalErrorCount).toBe(0);
  expect(result.messages).toMatchObject([
    { ruleId: "actalog/no-e2e-network-mock", messageId: "policy" },
  ]);
});

it.each(fixtureCases)(
  "checks %s %s",
  async (ruleId, fixtureFile, expectedNegativeMessages) => {
    const fixtures =
      expectedNegativeMessages.length === 0
        ? [["positive", []] as const]
        : [
            ["positive", []] as const,
            ["negative", expectedNegativeMessages] as const,
          ];

    await Promise.all(
      fixtures.map(async ([kind, expectedMessages]) => {
        const fixturePath = path.join(
          import.meta.dirname,
          "fixtures",
          kind,
          fixtureFile,
        );
        const isDirectory = statSync(fixturePath).isDirectory();
        const linter = new ESLint({
          ...lintOptions,
          cwd: isDirectory ? fixturePath : frontendDirectory,
        });
        const results = await linter.lintFiles(isDirectory ? "." : fixturePath);

        expect(results.length).toBeGreaterThan(0);
        const messages = results
          .toSorted((left, right) =>
            FILE_ORDER.compare(left.filePath, right.filePath),
          )
          .flatMap((result) => result.messages);

        expect(messages.filter((message) => message.ruleId == null)).toEqual(
          [],
        );
        expect(
          messages
            .filter((message) => message.ruleId === `actalog/${ruleId}`)
            .map((message) => message.message),
        ).toEqual(expectedMessages);
      }),
    );
  },
);
