import { beforeAll, describe, expect, it } from "vitest";

import { SEVERITY_LEVELS } from "./constants.ts";
import type { SyntaxCase } from "./syntax-cases.ts";
import { RULE_IDS, syntaxCases } from "./syntax-cases.ts";
import { CONFIG_LOAD_TIMEOUT_MS, createSyntaxLinter } from "./syntax-linter.ts";

const SYNTAX_RULE_IDS = new Set<string>(Object.values(RULE_IDS));

describe("effective syntax and filename policies after the Oxlint bridge", () => {
  const linter = createSyntaxLinter(SYNTAX_RULE_IDS);

  beforeAll(async () => {
    await linter.calculateConfigForFile("eslint.config.ts");
  }, CONFIG_LOAD_TIMEOUT_MS);

  it.each([
    ".output/server/index.mjs",
    ".vercel/output/index.mjs",
    "coverage/index.ts",
    "playwright-report/index.js",
    "test-results/result.js",
    "eslint-plugin-actalog/fixtures/negative/no-test-instanceof-assertion.ts",
    "src/routeTree.gen.ts",
  ])("ignores %s through ESLint global ignores", async (filePath) => {
    expect(await linter.isPathIgnored(filePath)).toBe(true);
  });

  it.each<SyntaxCase>(syntaxCases)(
    "%s in %s",
    async (...[_name, filePath, code, expected]: SyntaxCase) => {
      const [result] = await linter.lintText(code, { filePath });

      expect.assert(result != null);
      expect(result.fatalErrorCount).toBe(0);
      expect(result.messages).toMatchObject(
        expected.map((report) => ({
          ...report,
          severity: SEVERITY_LEVELS.Error,
        })),
      );
    },
  );

  it("waives a server catch without waiving a class on the same line", async () => {
    const [result] = await linter.lintText(
      `// eslint-disable-next-line ${RULE_IDS.ServerTryCatch} -- Test a policy waiver.
try { class Service {} } catch {}`,
      { filePath: "src/policy.mod.server.ts" },
    );

    expect.assert(result != null);
    expect(result.fatalErrorCount).toBe(0);
    expect(result.messages).toMatchObject([
      {
        ruleId: RULE_IDS.RestrictedSyntax,
        line: 2,
        severity: SEVERITY_LEVELS.Error,
      },
    ]);
    expect(result.suppressedMessages).toMatchObject([
      {
        ruleId: RULE_IDS.ServerTryCatch,
        line: 2,
        severity: SEVERITY_LEVELS.Error,
      },
    ]);
  });

  it("reports an unused server catch waiver as an error", async () => {
    const [result] = await linter.lintText(
      `// eslint-disable-next-line ${RULE_IDS.ServerTryCatch} -- Test an unused waiver.
try {} finally {}`,
      { filePath: "src/policy.mod.server.ts" },
    );

    expect.assert(result != null);
    expect(result.fatalErrorCount).toBe(0);
    expect(result.suppressedMessages).toEqual([]);
    expect(result.messages).toMatchObject([
      {
        ruleId: null,
        line: 1,
        severity: SEVERITY_LEVELS.Error,
      },
    ]);
    expect(result.messages[0]?.message).toContain(
      "Unused eslint-disable directive",
    );
  });
});
