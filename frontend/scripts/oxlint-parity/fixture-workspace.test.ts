import { mkdir, symlink } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it, onTestFinished } from "vitest";

import { runEslintOnCase } from "./eslint-runner.ts";
import {
  createFixtureWorkspace,
  normalizeRuleGlobals,
} from "./fixture-workspace.ts";
import { runOxlintOnGroup } from "./oxlint-runner.ts";
import { createTemporaryDirectory } from "./parity-test-helpers.ts";
import { sanitizeRelativeFixturePath } from "./replay-scope.ts";
import type { CapturedCase } from "./types.ts";

const RECOGNIZED_GLOBAL_ALIAS_CASE: CapturedCase = {
  caseHash: "global-aliases-clean",
  code: "writableAlias = 1; writableCanonical = 1; boolWritable = 1; void readonlyAlias; void readonlyCanonical; void boolReadonly;\n",
  globals: {
    boolReadonly: false,
    boolWritable: true,
    ignoredInvalid: "unsupported",
    ignoredNumber: 42,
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
  it("resolves symlinked temp roots and sanitizes nested, dot, traversal, and unknown filenames", async () => {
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
      resolveRelativePath: (testCase) =>
        sanitizeRelativeFixturePath(testCase.filename, "case.ts", ".ts"),
      typeAware: false,
    });
    onTestFinished(async () => workspace.cleanup());

    const [nestedRow, fallbackRow] = workspace.rows;
    expect.assert(nestedRow != null && fallbackRow != null);
    expect(nestedRow.relativePath).toBe("nested/sub/widget.vue.ts");
    expect(fallbackRow.relativePath).toBe("case.ts");

    expect(workspace.resolveRow(nestedRow.fullPath)).toBe(nestedRow);
    expect(workspace.resolveRow(nestedRow.realPath)).toBe(nestedRow);
    expect(workspace.resolveRow("case-0/nested/sub/widget.vue.ts")).toBe(
      nestedRow,
    );
    expect(
      workspace.resolveRow(String.raw`case-0\nested\sub\widget.vue.ts`),
    ).toBe(nestedRow);
    expect(workspace.resolveRow("case-1/case.ts")).toBe(fallbackRow);
  });

  it("normalizes global aliases and off while ignoring unsupported values in both runners", async () => {
    expect(normalizeRuleGlobals({ invalid: "nope" })).toBeUndefined();
    expect(
      normalizeRuleGlobals({ disabledGlobal: "off", invalid: "nope" }),
    ).toEqual({ disabledGlobal: "off" });

    expect(
      runEslintOnCase({
        eslintRuleId: "no-undef",
        testCase: RECOGNIZED_GLOBAL_ALIAS_CASE,
        typeAware: false,
      }),
    ).toEqual({ parseError: false, reported: false });
    const cleanResult = await runOxlintOnGroup({
      cases: [RECOGNIZED_GLOBAL_ALIAS_CASE],
      oxlintRuleId: "no-undef",
      typeAware: false,
    });
    expect(cleanResult.status).toBe("ok");
    expect(
      cleanResult.observedSourceModes.get(
        RECOGNIZED_GLOBAL_ALIAS_CASE.caseHash,
      ),
    ).toBe("script");
    expect(cleanResult.parseErrorHashes.size).toBe(0);
    expect(
      cleanResult.reportedHashes.has(RECOGNIZED_GLOBAL_ALIAS_CASE.caseHash),
    ).toBe(false);

    expect(
      runEslintOnCase({
        eslintRuleId: "no-undef",
        testCase: DISABLED_GLOBAL_CASE,
        typeAware: false,
      }),
    ).toEqual({ parseError: false, reported: true });
    const reportResult = await runOxlintOnGroup({
      cases: [DISABLED_GLOBAL_CASE],
      oxlintRuleId: "no-undef",
      typeAware: false,
    });
    expect(reportResult.status).toBe("ok");
    expect(
      reportResult.observedSourceModes.get(DISABLED_GLOBAL_CASE.caseHash),
    ).toBe("script");
    expect(reportResult.parseErrorHashes.size).toBe(0);
    expect(reportResult.reportedHashes.has(DISABLED_GLOBAL_CASE.caseHash)).toBe(
      true,
    );
  });
});
