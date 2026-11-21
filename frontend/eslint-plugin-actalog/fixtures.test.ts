import { readFileSync } from "node:fs";
import path from "node:path";

import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { expect, it } from "vitest";

import actalog from "./index.ts";

const TYPED_LINT_TIMEOUT_MS = 30_000;
const frontendDirectory = path.join(import.meta.dirname, "..");
const fixtureRules = Object.entries(actalog.rules).filter(
  // This rule reports every file in its scope. It has no accepted code.
  ([ruleId]) => ruleId !== "require-module-file-name",
);

it.each(fixtureRules)(
  "checks the %s fixtures",
  async (ruleId, rule) => {
    const linter = new ESLint({
      cwd: path.join(import.meta.dirname, "fixtures", ruleId),
      overrideConfigFile: true,
      overrideConfig: [
        {
          files: ["**/*.{ts,tsx,mts,cts}"],
          languageOptions: {
            parser: tseslint.parser,
            parserOptions: {
              projectService: true,
              tsconfigRootDir: frontendDirectory,
            },
          },
          linterOptions: { reportUnusedDisableDirectives: "error" },
          plugins: {
            // @ts-expect-error TS2322: The @typescript-eslint/utils rule context has members that the ESLint 10 rule context lacks, such as parserOptions and getAncestors.
            actalog,
          },
          rules: { [`actalog/${ruleId}`]: "error" },
        },
      ],
    });
    const results = await linter.lintFiles(".");
    const templates = new Map(Object.entries(rule.meta.messages));
    for (const { filePath, messages, suppressedMessages } of results) {
      expect({ filePath, messages }).toEqual({ filePath, messages: [] });
      const source = readFileSync(filePath, "utf-8");
      const directiveCount = source.split("eslint-disable").length - 1;
      expect(suppressedMessages).toHaveLength(directiveCount);
      for (const {
        line,
        message,
        messageId,
        suppressions,
      } of suppressedMessages) {
        const [expectedId, ...text] = (
          suppressions[0]?.justification ?? ""
        ).split(" ");
        expect(messageId).toBe(expectedId);
        const template = templates.get(messageId ?? "");
        expect.assert(template != null);
        const computedText = text.join(" ").trim();
        const requiresText = template.includes("{{");
        expect.assert(
          requiresText === (computedText !== ""),
          `${filePath}:${line}: ${messageId} ${requiresText ? "requires" : "must not have"} computed text.`,
        );
        expect(message).toContain(computedText);
      }
    }
    expect(results.flatMap((result) => result.suppressedMessages)).not.toEqual(
      [],
    );
  },
  TYPED_LINT_TIMEOUT_MS,
);
