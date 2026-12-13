import process from "node:process";

import { describe, expect, it, onTestFinished, vi } from "vitest";

import type { runParityHarness } from "./engine.ts";

const CLI_ENTRY_CASES = [
  {
    evaluation: {
      acceptedCount: 0,
      countedFindings: [
        {
          caseHash: "miss-1",
          code: "var bad = 1;",
          kind: "miss" as const,
          matchesConfigOptions: true,
          options: [],
          rule: "no-var",
        },
      ],
      pinnedCountDrops: [],
      shouldFail: true,
      staleEntries: [],
      zeroMatchingOptionCoverageRules: ["eqeqeq"],
    },
    expectedExitCode: 1,
    expectedOutput: [
      'MISS: no-var [miss-1] opts=[] "var bad = 1;"',
      "Stale accepted-difference entries: 0",
      "Rules with zero matching-option coverage: 1",
      "",
    ].join("\n"),
    label: "failing",
  },
  {
    evaluation: {
      acceptedCount: 0,
      countedFindings: [],
      pinnedCountDrops: [],
      shouldFail: false,
      staleEntries: [],
      zeroMatchingOptionCoverageRules: [],
    },
    expectedExitCode: 0,
    expectedOutput: [
      "Stale accepted-difference entries: 0",
      "Rules with zero matching-option coverage: 0",
      "",
    ].join("\n"),
    label: "passing",
  },
] as const;

describe("oxlint-parity CLI entry point", () => {
  it.each(CLI_ENTRY_CASES)(
    "writes formatted stdout and sets exit code $expectedExitCode for a $label CLI run",
    async ({ evaluation, expectedExitCode, expectedOutput }) => {
      const previousExitCode = process.exitCode;
      const didWriteStdout = vi
        .spyOn(process.stdout, "write")
        .mockReturnValue(true);
      onTestFinished(() => {
        vi.doUnmock("./engine.ts");
        vi.resetModules();
        didWriteStdout.mockRestore();
        process.exitCode = previousExitCode;
      });

      process.exitCode = undefined;
      vi.resetModules();
      vi.doMock(import("./engine.ts"), () => ({
        runParityHarness: vi.fn<typeof runParityHarness>().mockResolvedValue({
          evaluation,
          pluginCoverage: [],
          ruleResults: [],
        }),
      }));
      await import("../oxlint-parity.ts");

      expect(didWriteStdout).toHaveBeenCalledTimes(1);
      expect(didWriteStdout).toHaveBeenCalledWith(expectedOutput);
      expect(process.exitCode).toBe(expectedExitCode);
    },
  );
});
