import { describe, expect, it } from "vitest";

import { runEslintOnCase } from "./eslint-runner.ts";
import { normalizeRuleGlobals } from "./fixture-workspace.ts";
import { runOxlintOnGroup } from "./oxlint-runner.ts";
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
      globals: RECOGNIZED_GLOBAL_ALIAS_CASE.globals ?? {},
      options: [],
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
      globals: DISABLED_GLOBAL_CASE.globals ?? {},
      options: [],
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
