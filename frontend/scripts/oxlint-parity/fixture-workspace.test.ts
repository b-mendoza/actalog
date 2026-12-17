import { mkdir, readFile, realpath, symlink } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it, onTestFinished } from "vitest";

import { runEslintOnCase } from "./eslint-runner.ts";
import {
  createFixtureWorkspace,
  normalizeRuleGlobals,
} from "./fixture-workspace.ts";
import { runOxlintOnGroup } from "./oxlint-runner.ts";
import { createTemporaryDirectory } from "./parity-test-helpers.ts";
import { resolveTypedFixture } from "./replay-scope.ts";
import type { CapturedCase } from "./types.ts";

const IGNORED_GLOBAL_NUMBER = 42;

const RECOGNIZED_GLOBAL_ALIAS_CASE: CapturedCase = {
  caseHash: "global-aliases-clean",
  code: "writableAlias = 1; writableCanonical = 1; boolWritable = 1; void readonlyAlias; void readonlyCanonical; void boolReadonly;\n",
  globals: {
    boolReadonly: false,
    boolWritable: true,
    ignoredInvalid: "unsupported",
    ignoredNumber: IGNORED_GLOBAL_NUMBER,
    readonlyAlias: "readable",
    readonlyCanonical: "readonly",
    writableAlias: "writeable",
    writableCanonical: "writable",
  },
  hasCustomParser: false,
  kind: "valid",
  options: [],
  rule: "no-undef",
  sourceType: "script",
};

const DISABLED_GLOBAL_CASE: CapturedCase = {
  caseHash: "global-off",
  code: "void disabledGlobal;\n",
  globals: { disabledGlobal: "off" },
  hasCustomParser: false,
  kind: "invalid",
  options: [],
  rule: "no-undef",
  sourceType: "script",
};

describe("fixture workspace and runner helpers", () => {
  it("keeps staged paths inside their case roots through a symlink", async () => {
    const outerDirectory = await createTemporaryDirectory(
      "oxlint-parity-symlink-root-",
      onTestFinished,
    );
    const realParent = path.join(outerDirectory, "real-parent");
    const linkedParent = path.join(outerDirectory, "linked-parent");
    await mkdir(realParent, { recursive: true });
    await symlink(realParent, linkedParent);

    const workspace = await createFixtureWorkspace({
      cases: [
        {
          caseHash: "nested-unknown",
          code: "export const a = 1;\n",
          filename: String.raw`C:\..\.\nested\sub\widget.vue`,
          hasCustomParser: false,
          kind: "valid",
          options: [],
          rule: "no-var",
        },
        {
          caseHash: "traversal-only",
          code: "export const b = 2;\n",
          filename: "../../.",
          hasCustomParser: false,
          kind: "valid",
          options: [],
          rule: "no-var",
        },
      ],
      parentDirectory: linkedParent,
      prefix: "workspace-",
      resolveFixture: resolveTypedFixture,
      typeAware: false,
    });
    onTestFinished(async () => workspace.cleanup());

    const [nestedRow, fallbackRow] = workspace.rows;
    expect.assert(nestedRow != null && fallbackRow != null);
    expect(nestedRow.relativePath).toBe("nested/sub/widget.vue.ts");
    expect(fallbackRow.relativePath).toBe("case.ts");

    const realWorkspaceDirectory = await realpath(workspace.directory);
    const nestedCaseRoot = path.join(
      realWorkspaceDirectory,
      nestedRow.caseDirectoryName,
    );
    const fallbackCaseRoot = path.join(
      realWorkspaceDirectory,
      fallbackRow.caseDirectoryName,
    );
    const nestedRealFile = await realpath(nestedRow.fullPath);
    const fallbackRealFile = await realpath(fallbackRow.fullPath);

    expect(path.relative(nestedCaseRoot, nestedRealFile)).toBe(
      path.join("nested", "sub", "widget.vue.ts"),
    );
    expect(path.relative(fallbackCaseRoot, fallbackRealFile)).toBe("case.ts");
    expect(await readFile(nestedRealFile, "utf-8")).toBe(
      "export const a = 1;\n",
    );
    expect(await readFile(fallbackRealFile, "utf-8")).toBe(
      "export const b = 2;\n",
    );

    expect(workspace.resolveRow(nestedRow.fullPath)).toMatchObject({
      index: 0,
    });
    expect(workspace.resolveRow(nestedRow.realPath)).toMatchObject({
      index: 0,
    });
    expect(
      workspace.resolveRow("case-0/nested/sub/widget.vue.ts"),
    ).toMatchObject({ index: 0 });
    expect(
      workspace.resolveRow(String.raw`case-0\nested\sub\widget.vue.ts`),
    ).toMatchObject({ index: 0 });
    expect(workspace.resolveRow(fallbackRow.fullPath)).toMatchObject({
      index: 1,
    });
    expect(workspace.resolveRow(fallbackRow.realPath)).toMatchObject({
      index: 1,
    });
    expect(workspace.resolveRow("case-1/case.ts")).toMatchObject({ index: 1 });
  });

  it("preserves global access aliases and ignores unsupported values in both runners", async () => {
    expect(normalizeRuleGlobals({ invalid: "nope" })).toBeUndefined();
    expect(
      normalizeRuleGlobals({
        ...RECOGNIZED_GLOBAL_ALIAS_CASE.globals,
        disabledGlobal: "off",
      }),
    ).toEqual({
      boolReadonly: "readonly",
      boolWritable: "writable",
      disabledGlobal: "off",
      readonlyAlias: "readonly",
      readonlyCanonical: "readonly",
      writableAlias: "writable",
      writableCanonical: "writable",
    });

    expect(
      runEslintOnCase({
        eslintRuleId: "no-undef",
        testCase: RECOGNIZED_GLOBAL_ALIAS_CASE,
      }),
    ).toBe("clean");
    const recognizedOxlintResults = await runOxlintOnGroup({
      cases: [RECOGNIZED_GLOBAL_ALIAS_CASE],
      eslintRuleId: "no-undef",
      typeAware: false,
    });
    expect(recognizedOxlintResults?.map((result) => result.verdict)).toEqual([
      "clean",
    ]);

    expect(
      runEslintOnCase({
        eslintRuleId: "no-undef",
        testCase: DISABLED_GLOBAL_CASE,
      }),
    ).toBe("report");
    const disabledOxlintResults = await runOxlintOnGroup({
      cases: [DISABLED_GLOBAL_CASE],
      eslintRuleId: "no-undef",
      typeAware: false,
    });
    expect(disabledOxlintResults?.map((result) => result.verdict)).toEqual([
      "report",
    ]);
  });
});
