import { describe, expect, it } from "vitest";

import { shouldSkipImportCase } from "./adapters.ts";
import { parseEnabledNativeRules } from "./oxlint-config.ts";

const OPTION_B_VALUE = 2;

describe("oxlint-parity rule selection and import skips", () => {
  it("indexes configured options in first-key order, replaces canonical duplicates, and keeps enabled options on off", () => {
    const [rule] = parseEnabledNativeRules({
      overrides: [
        { rules: { eqeqeq: ["error", "always"] } },
        { rules: { eqeqeq: ["warn", { b: OPTION_B_VALUE, a: 1 }] } },
        { rules: { eqeqeq: "off" } },
      ],
      rules: { eqeqeq: ["error", { a: 1, b: OPTION_B_VALUE }] },
    });
    expect.assert(rule != null);
    const tuples = Array.from(rule.configuredOptions, ([, value]) => value);
    expect(tuples).toEqual([[{ b: OPTION_B_VALUE, a: 1 }], ["always"]]);
    expect(JSON.stringify(tuples[0])).toBe('[{"b":2,"a":1}]');
  });

  it("skips import/first fixture with backslash test\\fixtures path and no resolver", () => {
    expect(
      shouldSkipImportCase({
        caseHash: "import-order-backslash",
        code: `statement(); import "./module";`,
        filename: String.raw`test\fixtures\example.js`,
        hasCustomParser: false,
        kind: "invalid",
        options: [],
        rule: "import/first",
      }),
    ).toBe(true);
  });
});
