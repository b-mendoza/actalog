import { describe, expect, it } from "vitest";

import { shouldSkipImportCase } from "./adapters.ts";

describe("oxlint-parity rule selection and import skips", () => {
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
