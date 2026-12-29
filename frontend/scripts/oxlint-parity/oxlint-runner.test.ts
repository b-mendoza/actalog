import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { describe, expect, it, onTestFinished, vi } from "vitest";

import { runOxlintOnGroup } from "./oxlint-runner.ts";
import { createTemporaryDirectory } from "./parity-test-helpers.ts";
import type { CapturedCase } from "./types.ts";

const sourceModePlugin = vi.hoisted(() => ({ path: null as string | null }));

vi.mock(import("./oxlint-source-mode.ts"), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    buildSourceModeOxlintConfig: (rows) => {
      const config = original.buildSourceModeOxlintConfig(rows);
      return sourceModePlugin.path == null || !("jsPlugins" in config)
        ? config
        : { ...config, jsPlugins: [sourceModePlugin.path] };
    },
  };
});

const EXECUTABLE_MODE = 0o755;
const PARSE_AND_REPORT_LAUNCHER = `#!/bin/sh
printf '%s\\n' '{"diagnostics":[{"filename":"case-0/case.mjs"},{"code":"eslint(no-var)","filename":"case-0/case.mjs"},{"code":"eslint(no-var)","filename":"case-1/case.mjs"},{"filename":"case-1/case.mjs"},{"code":"parity-source-mode(observe-source-type)","filename":"case-2/eligible.js","message":"sourceType:script"},{"code":"parity-source-mode(observe-source-type)","filename":"case-2/eligible.js","message":"malformed"},{"code":"parity-source-mode(observe-source-type)","filename":"case-2/eligible.js","message":"sourceType:module"},{"code":"parity-source-mode(observe-source-type)","filename":"case-2/eligible.js","message":"sourceType:unknown"},{"code":"parity-source-mode(observe-source-type)","filename":"case-3/typed.ts","message":"sourceType:module"}],"number_of_files":4}'
`;

const makeCase = (
  caseHash: string,
  code: string,
  extra: Partial<CapturedCase> = {},
): CapturedCase => ({
  caseHash,
  code,
  hasCustomParser: false,
  kind: "valid",
  options: [],
  rule: "no-var",
  ...extra,
});

describe("oxlint runner", () => {
  it("throws a runner error when the marker plugin fails to load", async () => {
    const directory = await mkdtemp(
      path.join(os.tmpdir(), "oxlint-parity-missing-plugin-"),
    );
    sourceModePlugin.path = path.join(directory, "missing-source-mode.ts");
    onTestFinished(async () => {
      sourceModePlugin.path = null;
      await rm(directory, { force: true, recursive: true });
    });

    await expect(
      runOxlintOnGroup({
        cases: [
          makeCase("module-export", "export const ok = 1;\n", {
            filename: "fixture.js",
          }),
        ],
        eslintRuleId: "no-var",
        typeAware: false,
      }),
    ).rejects.toThrow("Failed to load JS plugin");
  });

  it("keeps parse-error above report and applies only valid markers to eligible rows", async () => {
    const directory = await createTemporaryDirectory(
      "oxlint-parity-bin-",
      onTestFinished,
    );
    const oxlintBin = path.join(directory, "oxlint");
    await writeFile(oxlintBin, PARSE_AND_REPORT_LAUNCHER, {
      mode: EXECUTABLE_MODE,
    });

    const result = await runOxlintOnGroup({
      cases: [
        makeCase("parse-then-report", "var a = 1;\n", { kind: "invalid" }),
        makeCase("report-then-parse", "var b = 1;\n", { kind: "invalid" }),
        makeCase("marker-sequence", "export const c = 1;\n", {
          filename: "eligible.js",
        }),
        makeCase("ineligible-marker", "const d = 1;\n", {
          filename: "typed.ts",
        }),
      ],
      eslintRuleId: "no-var",
      oxlintBin,
      typeAware: false,
    });

    expect(result).toEqual([
      { observedSourceMode: "module", verdict: "parse-error" },
      { observedSourceMode: "module", verdict: "parse-error" },
      { observedSourceMode: "module", verdict: "clean" },
      { verdict: "clean" },
    ]);
  });
});
