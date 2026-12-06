import path from "node:path";

import { describe, expect, it, onTestFinished } from "vitest";

import { runParityCli } from "../oxlint-parity.ts";
import { getAdapterById } from "./adapters.ts";
import {
  createParityWorkspace,
  readCliReport,
  runParityProcess,
} from "./cli-test-workspace.ts";
import { loadEnabledNativeRules } from "./oxlint-config.ts";
import { loadSourcesConfig } from "./sources.ts";

const REACT_HOOKS_PIN = 11;

const createTestWorkspace = async (
  oxlintRules: Record<string, unknown>,
): Promise<string> =>
  createParityWorkspace(oxlintRules, {
    onCleanup: (cleanup) => {
      onTestFinished(cleanup);
    },
  });

describe("oxlint-parity CLI and configuration", () => {
  it("loads enabled native rules from .oxlintrc.json and identifies native-only rules", () => {
    const rules = loadEnabledNativeRules();
    expect(rules.length).toBeGreaterThan(0);

    const jsxFilenameRule = rules.find(
      (rule) => rule.oxlintRuleId === "react/jsx-filename-extension",
    );
    expect.assert(jsxFilenameRule != null);
    expect(jsxFilenameRule.nativeOnly).toBe(true);
    expect(jsxFilenameRule.eslintRuleId).toBeNull();
  });

  it("does not compare import cases configured for a different resolver", () => {
    const adapter = getAdapterById("import-x");
    expect.assert(adapter?.shouldSkipCase != null);
    const testCase = {
      caseHash: "webpack-query-import",
      code: `import x from "./bar?x"; import y from "./bar?y";`,
      hasCustomParser: false,
      kind: "invalid" as const,
      options: [],
      rule: "import/no-duplicates",
    };

    expect(adapter.shouldSkipCase(testCase, "/upstream")).toBeNull();
    expect(
      adapter.shouldSkipCase(
        {
          ...testCase,
          settings: { "import-x/resolver": "webpack" },
        },
        "/upstream",
      ),
    ).not.toBeNull();
    expect(
      adapter.shouldSkipCase(
        {
          ...testCase,
          settings: { "import-x/resolver-next": [] },
        },
        "/upstream",
      ),
    ).not.toBeNull();
  });

  it("compares import order even when a fixture sets a resolver", () => {
    const adapter = getAdapterById("import-x");
    expect.assert(adapter?.shouldSkipCase != null);

    expect(
      adapter.shouldSkipCase(
        {
          caseHash: "import-order",
          code: `statement(); import "./module";`,
          hasCustomParser: false,
          kind: "invalid",
          options: [],
          rule: "import/first",
          settings: { "import-x/resolver": "webpack" },
        },
        "/upstream",
      ),
    ).toBeNull();
  });

  it("loads pinned SHA-256 hashes for all upstream sources", () => {
    const sources = loadSourcesConfig();
    expect(sources.map((entry) => entry.id)).toEqual([
      "eslint",
      "promise",
      "n",
      "vitest",
      "jsx-a11y-x",
      "unicorn",
      "typescript-eslint",
      "import-x",
      "react-hooks",
    ]);
  });

  it("exits cleanly when filtered to a non-matching rule in offline mode", async () => {
    const exitCode = await runParityCli([
      "--offline",
      "--rule",
      "__no-such-rule__",
    ]);
    expect(exitCode).toBe(0);
  });

  it("fails full and plugin-filtered CLI runs with actual 0 when a pinned plugin has no enabled rules", async () => {
    const workspaceDirectory = await createTestWorkspace({});
    const pluginReportPath = path.join(workspaceDirectory, "plugin.json");

    const pluginRun = await runParityProcess(workspaceDirectory, [
      "--offline",
      "--plugin",
      "react-hooks",
      "--json",
      pluginReportPath,
    ]);
    expect(pluginRun.exitCode).toBe(1);
    expect(pluginRun.stdout).toContain(
      `PINNED DROP: react-hooks captured 0 < pinned ${String(REACT_HOOKS_PIN)}`,
    );
    const pluginReport = await readCliReport(pluginReportPath);
    expect(pluginReport.evaluation.shouldFail).toBe(true);
    expect(pluginReport.evaluation.pinnedCountDrops).toEqual([
      { actual: 0, expected: REACT_HOOKS_PIN, plugin: "react-hooks" },
    ]);

    const fullRun = await runParityProcess(workspaceDirectory, ["--offline"]);
    expect(fullRun.exitCode).toBe(1);
    expect(fullRun.stdout).toContain(
      `PINNED DROP: react-hooks captured 0 < pinned ${String(REACT_HOOKS_PIN)}`,
    );

    const ruleFilteredRun = await runParityProcess(workspaceDirectory, [
      "--offline",
      "--plugin",
      "react-hooks",
      "--rule",
      "__no-such-rule__",
    ]);
    expect(ruleFilteredRun.exitCode).toBe(0);
  });
});
