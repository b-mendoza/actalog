import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

import { PLUGIN_NAMES, SEVERITY_LEVELS } from "./constants.ts";

const FRONTEND_DIRECTORY = path.join(import.meta.dirname, "..");
const CONFIG_LOAD_TIMEOUT_MS = 30_000;
const NO_USE = `${PLUGIN_NAMES.ESLintCommunityComments}/no-use`;
const REQUIRE_DESCRIPTION = `${PLUGIN_NAMES.ESLintCommunityComments}/require-description`;
const ESLINT_RULE = `${PLUGIN_NAMES.Unicorn}/prefer-observer-apis`;
const ESLINT_RULE_IDS = new Set([NO_USE, REQUIRE_DESCRIPTION, ESLINT_RULE]);
const OXLINT_RULE = "typescript/no-explicit-any";

const lintWithOxlint = (code: string, filePath = "src/directive.mod.ts") => {
  const temporaryRoot = realpathSync(os.tmpdir());
  const directory = mkdtempSync(path.join(temporaryRoot, "actalog-oxlint-"));
  const file = path.join(directory, filePath);
  try {
    // Keep the app TS config and generated lint policy without writing test input into the worktree.
    mkdirSync(path.dirname(file), { recursive: true });
    copyFileSync(
      path.join(FRONTEND_DIRECTORY, "tsconfig.app.json"),
      path.join(directory, "tsconfig.json"),
    );
    copyFileSync(
      path.join(FRONTEND_DIRECTORY, ".oxlintrc.json"),
      path.join(directory, ".oxlintrc.json"),
    );
    symlinkSync(
      path.join(FRONTEND_DIRECTORY, "node_modules"),
      path.join(directory, "node_modules"),
      "junction",
    );
    writeFileSync(file, code);
    return spawnSync(
      process.execPath,
      [
        path.join(FRONTEND_DIRECTORY, "node_modules/oxlint/bin/oxlint"),
        "--deny-warnings",
        "--format=agent",
        "--threads=1",
        path.relative(directory, file),
      ],
      { cwd: directory, encoding: "utf-8" },
    );
  } finally {
    rmSync(directory, { recursive: true });
  }
};

describe("ESLint directive policy", () => {
  const linter = new ESLint({
    cwd: FRONTEND_DIRECTORY,
    overrideConfigFile: path.join(FRONTEND_DIRECTORY, "eslint.config.ts"),
    overrideConfig: {
      languageOptions: { parserOptions: { projectService: false } },
    },
    ruleFilter: ({ ruleId }) => ESLINT_RULE_IDS.has(ruleId),
  });

  beforeAll(async () => {
    await linter.calculateConfigForFile("src/directive.mod.ts");
  }, CONFIG_LOAD_TIMEOUT_MS);

  const lintDirective = async (directive: string) => {
    const [result] = await linter.lintText(`${directive}\nexport {};`, {
      filePath: "src/directive.mod.ts",
    });
    expect.assert(result != null);
    return result.messages;
  };

  it("reports an unused ESLint directive as an error", async () => {
    const messages = await lintDirective(
      `// eslint-disable-next-line ${ESLINT_RULE} -- Test an unused directive.`,
    );

    expect(messages).toMatchObject([
      { ruleId: null, severity: SEVERITY_LEVELS.Error },
    ]);
    expect(messages[0]?.message).toContain("Unused eslint-disable directive");
  });

  it("rejects an Oxlint disable-line directive", async () => {
    expect(
      await lintDirective(
        `// oxlint-disable-line ${OXLINT_RULE} -- Test an inline directive.`,
      ),
    ).toEqual([
      expect.objectContaining({
        ruleId: NO_USE,
        severity: SEVERITY_LEVELS.Error,
      }),
    ]);
  });

  it("rejects an Oxlint disable-next-line directive without a reason", async () => {
    expect(
      await lintDirective(`// oxlint-disable-next-line ${OXLINT_RULE}`),
    ).toEqual([
      expect.objectContaining({
        ruleId: REQUIRE_DESCRIPTION,
        severity: SEVERITY_LEVELS.Error,
      }),
    ]);
  });

  it("accepts an Oxlint disable-next-line directive with a reason", async () => {
    expect(
      await lintDirective(
        `// oxlint-disable-next-line ${OXLINT_RULE} -- Oxlint owns this rule.`,
      ),
    ).toEqual([]);
  });
});

describe("Oxlint directive policy", () => {
  it("reports an unused Oxlint directive as an error", () => {
    const result = lintWithOxlint(
      `// oxlint-disable-next-line ${OXLINT_RULE} -- Test an unused directive.\nexport const VALUE = 1;\n`,
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toContain("error: Unused oxlint-disable directive");
  });

  it("accepts its own rule id in an Oxlint directive", () => {
    const result = lintWithOxlint(
      `// oxlint-disable-next-line ${OXLINT_RULE} -- Test a used directive.\nexport type Value = any;\n`,
    );

    expect(result.status).toBe(0);
    expect(result.stdout).toBe("");
  });

  it("does not suppress an Oxlint rule with an ESLint directive", () => {
    const result = lintWithOxlint(
      `// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Test an ESLint directive.\nexport type Value = any;\n`,
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toContain("typescript(no-explicit-any)");
    expect(result.stdout).not.toContain("Unused eslint-disable directive");
  });
});

describe("Oxlint JSX module filenames", () => {
  it.each([
    ["src/view.mod.tsx", 'export const view = "no JSX";', 1],
    ["src/view.mod.tsx", "", 1],
    ["src/view.mod.tsx", "export const view = <div />;", 0],
    ["src/view.mod.tsx", "export const view = <>fragment</>;", 0],
    ["src/routes/view.mod.tsx", 'export const view = "no JSX";', 0],
    ["src/view.mod.test.tsx", 'export const view = "no JSX";', 0],
  ])("enforces JSX in a module at %s: %j", (filePath, code, status) => {
    const result = lintWithOxlint(code, filePath);

    expect(result.error).toBeUndefined();
    expect(result.stderr).toBe("");
    expect(result.status).toBe(status);
    expect(result.stdout.includes("react(jsx-filename-extension)")).toBe(
      status === 1,
    );
  });
});
