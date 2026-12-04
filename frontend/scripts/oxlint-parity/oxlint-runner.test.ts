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

    expect(result.status, result.errorMessage).toBe("ok");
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
});
