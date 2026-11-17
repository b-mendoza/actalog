import { statSync } from "node:fs";
import path from "node:path";

import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { beforeAll, expect, it } from "vitest";

import { fixtureCases } from "./fixture-cases.ts";
import actalog from "./index.ts";

const TYPED_LINT_SETUP_TIMEOUT_MS = 30_000;
const FILE_ORDER = new Intl.Collator("en");
const frontendDirectory = path.join(import.meta.dirname, "..");

const rules = Object.fromEntries(
  Object.keys(actalog.rules)
    .filter((ruleId) => ruleId !== "require-module-file-name")
    .map((ruleId) => [`actalog/${ruleId}`, "error"] as const),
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

beforeAll(async () => {
  const linter = new ESLint({ ...lintOptions, cwd: frontendDirectory });
  // Build the TypeScript program before the first test starts.
  await linter.lintFiles(import.meta.filename);
}, TYPED_LINT_SETUP_TIMEOUT_MS);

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
