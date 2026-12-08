import path from "node:path";

import { describe, expect, it, onTestFinished, vi } from "vitest";

import {
  createParityWorkspace,
  offlineRuleArguments,
  readCliReport,
  runParityProcess,
  writeCachedUpstreamArchive,
} from "./cli-test-workspace.ts";

// This test starts the parity CLI and both type-aware linters as child processes.
const CLI_PROCESS_TIMEOUT_MS = 30_000;
vi.setConfig({ testTimeout: CLI_PROCESS_TIMEOUT_MS });

const TYPED_JS_RULE = "typescript/await-thenable";
const TYPED_JS_CONFIG = { [TYPED_JS_RULE]: "error" };
const TYPED_JS_ARCHIVE = {
  "packages/eslint-plugin/tests/rules/await-thenable.test.ts": `
    import { RuleTester } from "@typescript-eslint/rule-tester";
    new RuleTester().run("await-thenable", {}, {
      valid: [],
      invalid: [
        { filename: "fixture.mts", code: 'declare global { var parityNonThenable: number; } export async function run() { await "not a promise"; }', errors: [{ messageId: "await" }] },
        { filename: "fixture.cts", code: "export async function run() { await 1; }", errors: [{ messageId: "await" }] },
        { filename: "fixture.js", code: "async function run() { await parityNonThenable; }", errors: [{ messageId: "await" }] },
        { filename: "fixture.jsx", code: "async function run() { await 1; return <div />; }", errors: [{ messageId: "await" }] },
        { filename: "fixture.mjs", code: "export async function run() { await 1; }", errors: [{ messageId: "await" }] },
        { filename: "fixture.cjs", code: "async function run() { await 1; } module.exports = { run };", errors: [{ messageId: "await" }] },
      ],
    });`,
};

describe("oxlint-parity typed JavaScript replay", () => {
  it.each([
    { ciValue: undefined, label: "local inference" },
    { ciValue: "true", label: "CI=true" },
  ])(
    "compares type-aware diagnostics for .js, .jsx, .mjs, .cjs, .mts, and .cts under $label",
    async ({ ciValue }) => {
      vi.stubEnv("CI", ciValue);
      onTestFinished(() => {
        vi.unstubAllEnvs();
      });
      const workspace = await createParityWorkspace(TYPED_JS_CONFIG, {
        onCleanup: onTestFinished,
      });
      await writeCachedUpstreamArchive(
        workspace,
        "typescript-eslint",
        TYPED_JS_ARCHIVE,
      );

      const reportPath = path.join(workspace, "typed-js-ci.json");
      const result = await runParityProcess(
        workspace,
        offlineRuleArguments(TYPED_JS_RULE, reportPath),
      );

      expect(result.exitCode).toBe(0);
      const report = await readCliReport(reportPath);
      expect(report.pluginCoverage).toEqual([
        { captured: 6, compared: 6, plugin: "typescript-eslint" },
      ]);
      expect(report.ruleResults).toEqual([
        {
          agreeCount: 6,
          findings: [],
          matchingOptionComparedCount: 6,
          oxlintRuleId: TYPED_JS_RULE,
          skippedCount: 0,
          unsupportedOptionGroups: [],
          unsupportedScopeSkips: [],
        },
      ]);
    },
  );
});
