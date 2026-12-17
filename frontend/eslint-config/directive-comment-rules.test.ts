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

import { beforeAll, describe, expect, it } from "vitest";

import { SEVERITY_LEVELS } from "./constants.ts";
import { CONFIG_LOAD_TIMEOUT_MS, createSyntaxLinter } from "./syntax-linter.ts";

const FRONTEND_DIRECTORY = path.join(import.meta.dirname, "..");
const NO_USE = "@eslint-community/eslint-comments/no-use";
const REQUIRE_DESCRIPTION =
  "@eslint-community/eslint-comments/require-description";
const ESLINT_RULE_IDS = new Set([NO_USE, REQUIRE_DESCRIPTION]);
const OXLINT_RULE = "typescript/no-explicit-any";
const UNUSED_OXLINT_DIRECTIVE_LINE =
  /^src\/directive\.mod\.ts:1:\d+: error: Unused oxlint-disable directive/v;
const EXPLICIT_ANY_LINE_4 =
  /^src\/directive\.mod\.ts:4:\d+: error typescript\(no-explicit-any\):/v;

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
  const linter = createSyntaxLinter(ESLINT_RULE_IDS);

  beforeAll(async () => {
    await linter.calculateConfigForFile("src/directive.mod.ts");
  }, CONFIG_LOAD_TIMEOUT_MS);

  it("requires a reason and next-line scope for Oxlint waivers", async () => {
    const [result] = await linter.lintText(
      [
        `// oxlint-disable-line ${OXLINT_RULE} -- Test an inline directive.`,
        "export const FIRST = 1;",
        `// oxlint-disable-next-line ${OXLINT_RULE}`,
        "export const SECOND = 2;",
        `// oxlint-disable-next-line ${OXLINT_RULE} -- Oxlint owns this rule.`,
        "export const THIRD = 3;",
      ].join("\n"),
      { filePath: "src/directive.mod.ts" },
    );

    expect.assert(result != null);
    expect(result.fatalErrorCount).toBe(0);
    expect(result.messages).toMatchObject(
      [
        { ruleId: NO_USE, line: 1 },
        { ruleId: REQUIRE_DESCRIPTION, line: 3 },
      ].map((report) => ({ ...report, severity: SEVERITY_LEVELS.Error })),
    );
  });
});

describe("Oxlint directive policy", () => {
  it("reports an unused Oxlint directive as an error", () => {
    const result = lintWithOxlint(
      `// oxlint-disable-next-line ${OXLINT_RULE} -- Test an unused directive.\nexport const VALUE = 1;\n`,
    );

    expect(result.error).toBeUndefined();
    expect(result.stderr).toBe("");
    expect(result.status).toBe(1);
    expect(result.stdout.split("\n").filter(Boolean)).toEqual([
      expect.stringMatching(UNUSED_OXLINT_DIRECTIVE_LINE),
    ]);
  });

  it("Oxlint honors only its own next-line waiver", () => {
    const result = lintWithOxlint(
      [
        `// oxlint-disable-next-line ${OXLINT_RULE} -- Test a used directive.`,
        "export type First = any;",
        "// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Test an ESLint directive.",
        "export type Second = any;",
      ].join("\n"),
    );

    expect(result.error).toBeUndefined();
    expect(result.stderr).toBe("");
    expect(result.status).toBe(1);
    expect(result.stdout.split("\n").filter(Boolean)).toEqual([
      expect.stringMatching(EXPLICIT_ANY_LINE_4),
    ]);
  });
});

describe("Oxlint JSX module filenames", () => {
  it.each([
    ["src/view.mod.tsx", 'export const view = "no JSX";', 1],
    ["src/view.mod.tsx", "", 1],
    ["src/view.mod.tsx", "export const view = <div />;", 0],
    ["src/routes/view.mod.tsx", 'export const view = "no JSX";', 0],
    ["src/view.mod.test.tsx", 'export const view = "no JSX";', 0],
  ])("enforces JSX in a module at %s: %j", (filePath, code, status) => {
    const result = lintWithOxlint(code, filePath);

    expect(result.error).toBeUndefined();
    expect(result.stderr).toBe("");
    expect(result.status).toBe(status);
    const jsxErrors = result.stdout
      .split("\n")
      .filter(
        (line) =>
          line.startsWith(`${filePath}:1:`) &&
          line.includes("error react(jsx-filename-extension):"),
      );
    expect(jsxErrors).toHaveLength(status);
    expect(result.stdout === "").toBe(status === 0);
  });
});
