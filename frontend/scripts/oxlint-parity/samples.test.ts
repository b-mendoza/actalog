import { describe, expect, it } from "vitest";

import { runEslintOnCase } from "./eslint-runner.ts";
import { runOxlintOnGroup } from "./oxlint-runner.ts";
import { loadKnownMissSamples } from "./samples/load-samples.ts";

const samples = loadKnownMissSamples();

describe("known Oxlint miss samples", () => {
  it.each(samples)(
    "$id: ESLint ($eslintRule) reports and Oxlint ($oxlintRule) still misses",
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
        eslintResult.reported,
        `Expected ESLint rule ${sample.eslintRule} to report on sample ${sample.id}`,
      ).toBe(true);

      const oxlintGroup = await runOxlintOnGroup({
        cases: [testCase],
        options: sample.options,
        oxlintRuleId: sample.oxlintRule,
        typeAware: false,
      });

      expect(
        oxlintGroup.status,
        `Oxlint failed unexpectedly for ${sample.id}: ${oxlintGroup.errorMessage ?? ""}`,
      ).not.toBe("error");

      const hasOxlintReported =
        oxlintGroup.status === "ok" &&
        oxlintGroup.reportedHashes.has(sample.id);
      expect(
        hasOxlintReported,
        `Oxlint now reports ${sample.oxlintRule} on sample ${sample.id}; ownership could move back from ${sample.eslintRule} to Oxlint`,
      ).toBe(false);
    },
  );
});
