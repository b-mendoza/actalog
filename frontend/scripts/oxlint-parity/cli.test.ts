import { describe, expect, it } from "vitest";

import { runParityCli } from "../oxlint-parity.ts";
import { getAdapterById } from "./adapters.ts";
import { loadEnabledNativeRules } from "./oxlint-config.ts";
import { loadSourcesConfig } from "./sources.ts";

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
});
