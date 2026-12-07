import { describe, expect, it } from "vitest";

import { runEslintOnCase } from "./eslint-runner.ts";
import { runOxlintOnGroup } from "./oxlint-runner.ts";
import { loadKnownMissSamples } from "./samples/load-samples.ts";

const samples = loadKnownMissSamples();

describe("known Oxlint parity samples", () => {
  it.each(samples)(
    "$id: ESLint ($eslintRule) reports and Oxlint ($oxlintRule) yields $expectedOxlint",
    async (sample) => {
      const testCase = {
        caseHash: sample.id,
        code: sample.code,
        filename: sample.filename,
        hasCustomParser: false,
        kind: "invalid" as const,
        options: sample.options,
        rule: sample.oxlintRule,
      };

      const eslintResult = runEslintOnCase({
        eslintRuleId: sample.eslintRule,
        testCase,
        typeAware: false,
      });

      expect(
        eslintResult,
        `Expected a clean ESLint run with a ${sample.eslintRule} diagnostic`,
      ).toEqual({ parseError: false, reported: true });

      const oxlintGroup = await runOxlintOnGroup({
        cases: [testCase],
        options: sample.options,
        oxlintRuleId: sample.oxlintRule,
        typeAware: false,
      });

      const expectedStatus =
        sample.expectedOxlint === "miss" ? "ok" : "unsupported-option";
      expect(
        oxlintGroup.status,
        `Unexpected Oxlint status for ${sample.id}: ${oxlintGroup.errorMessage ?? ""}`,
      ).toBe(expectedStatus);

      expect(
        oxlintGroup.parseErrorHashes.has(sample.id),
        `Oxlint could not parse sample ${sample.id}`,
      ).toBe(false);
      expect(
        oxlintGroup.reportedHashes.has(sample.id),
        `Oxlint now reports ${sample.oxlintRule} on sample ${sample.id}; ownership could move back from ${sample.eslintRule} to Oxlint`,
      ).toBe(false);
    },
  );
});
