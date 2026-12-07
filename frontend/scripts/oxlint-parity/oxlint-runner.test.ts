import path from "node:path";
import process from "node:process";

import { describe, expect, it, vi } from "vitest";

import { runOxlintOnGroup } from "./oxlint-runner.ts";

describe("oxlint runner", () => {
  it("finds the type-aware linter without pnpm's PATH", async () => {
    vi.stubEnv("PATH", path.dirname(process.execPath));
    const testCase = {
      caseHash: "await-string",
      code: 'await "not a promise";',
      hasCustomParser: false,
      kind: "invalid" as const,
      options: [],
      rule: "typescript/await-thenable",
    };

    const result = await runOxlintOnGroup({
      cases: [testCase],
      options: testCase.options,
      oxlintRuleId: testCase.rule,
      typeAware: true,
    });

    expect(result.status).toBe("ok");
    expect(result.reportedHashes.has(testCase.caseHash)).toBe(true);
  });

  it("isolates an unsupported rule option as a reported status instead of crashing", async () => {
    const testCase = {
      caseHash: "unsupported-opt-case",
      code: "var x = 1;\n",
      hasCustomParser: false,
      kind: "invalid" as const,
      options: [{ nonexistentParityOption: true }],
      rule: "no-var",
    };

    const result = await runOxlintOnGroup({
      cases: [testCase],
      options: testCase.options,
      oxlintRuleId: "no-var",
      typeAware: false,
    });

    expect(result.status).toBe("unsupported-option");
    expect(result.errorMessage ?? "").toContain("no-var");
    expect(result.reportedHashes.size).toBe(0);
  });

  it("reports rule diagnostics when options are valid", async () => {
    const validCase = {
      caseHash: "valid-const",
      code: "const x = 1;\n",
      hasCustomParser: false,
      kind: "valid" as const,
      options: [],
      rule: "no-var",
    };
    const invalidCase = {
      caseHash: "invalid-var",
      code: "var x = 1;\n",
      hasCustomParser: false,
      kind: "invalid" as const,
      options: [],
      rule: "no-var",
    };

    const result = await runOxlintOnGroup({
      cases: [validCase, invalidCase],
      options: [],
      oxlintRuleId: "no-var",
      typeAware: false,
    });

    expect(result.status).toBe("ok");
    expect(result.reportedHashes.has("valid-const")).toBe(false);
    expect(result.reportedHashes.has("invalid-var")).toBe(true);
  });

  it("stages unnamed plain JavaScript using the resolved module, commonjs, or script extension", async () => {
    const cases = [
      {
        caseHash: "default-module",
        code: "var defaultMod = 1;\n",
        hasCustomParser: false,
        kind: "valid" as const,
        options: [],
        rule: "no-implicit-globals",
      },
      {
        caseHash: "explicit-module",
        code: "var explicitMod = 1;\n",
        hasCustomParser: false,
        kind: "valid" as const,
        options: [],
        rule: "no-implicit-globals",
        sourceType: "module" as const,
      },
      {
        caseHash: "explicit-commonjs",
        code: "var cjsVar = 1;\n",
        hasCustomParser: false,
        kind: "valid" as const,
        options: [],
        rule: "no-implicit-globals",
        sourceType: "commonjs" as const,
      },
      {
        caseHash: "explicit-script",
        code: "var scriptVar = 1;\n",
        hasCustomParser: false,
        kind: "invalid" as const,
        options: [],
        rule: "no-implicit-globals",
        sourceType: "script" as const,
      },
    ];

    const result = await runOxlintOnGroup({
      cases,
      options: [],
      oxlintRuleId: "no-implicit-globals",
      typeAware: false,
    });

    expect(result.status).toBe("ok");
    expect(result.reportedHashes.has("default-module")).toBe(false);
    expect(result.reportedHashes.has("explicit-module")).toBe(false);
    expect(result.reportedHashes.has("explicit-commonjs")).toBe(false);
    expect(result.reportedHashes.has("explicit-script")).toBe(true);
  });

  it("preserves HEAD staging suffixes for nonempty explicit filenames like fixture.vue", async () => {
    const result = await runOxlintOnGroup({
      cases: [
        {
          caseHash: "vue-no-mode",
          code: "var v = 1;\n",
          filename: "fixture.vue",
          hasCustomParser: false,
          kind: "invalid" as const,
          options: [],
          rule: "no-implicit-globals",
        },
        {
          caseHash: "vue-module",
          code: "var v = 1;\n",
          filename: "fixture.vue",
          hasCustomParser: false,
          kind: "valid" as const,
          options: [],
          rule: "no-implicit-globals",
          sourceType: "module" as const,
        },
      ],
      options: [],
      oxlintRuleId: "no-implicit-globals",
      typeAware: false,
    });

    expect(result.status).toBe("ok");
    expect(result.reportedHashes.has("vue-no-mode")).toBe(true);
    expect(result.reportedHashes.has("vue-module")).toBe(false);
    expect(result.observedSourceModes.get("vue-no-mode")).toBe("script");
    expect(result.observedSourceModes.get("vue-module")).toBe("module");
  });

  it("distinguishes missing plain-JS markers from ineligible fixtures without counting markers as rule reports", async () => {
    const result = await runOxlintOnGroup({
      cases: [
        {
          caseHash: "suppressed-js",
          code: "/* oxlint-disable */\nexport const ok = 1;\n",
          filename: "suppressed.js",
          hasCustomParser: false,
          kind: "valid" as const,
          options: [],
          rule: "no-var",
        },
        {
          caseHash: "plain-module-js",
          code: "export const ok = 1;\n",
          filename: "plain.js",
          hasCustomParser: false,
          kind: "valid" as const,
          options: [],
          rule: "no-var",
        },
        {
          caseHash: "ineligible-ts",
          code: "const ok = 1;\n",
          filename: "typed.ts",
          hasCustomParser: false,
          kind: "valid" as const,
          options: [],
          rule: "no-var",
        },
      ],
      options: [],
      oxlintRuleId: "no-var",
      typeAware: false,
    });

    expect(result.status).toBe("ok");
    expect(result.reportedHashes.size).toBe(0);
    expect(result.observedSourceModes.get("suppressed-js")).toBe("missing");
    expect(result.observedSourceModes.get("plain-module-js")).toBe("module");
    expect(result.observedSourceModes.has("ineligible-ts")).toBe(false);
  });
});
