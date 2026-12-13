import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import process from "node:process";

import { describe, expect, it, onTestFinished, vi } from "vitest";

import { runOxlintOnGroup } from "./oxlint-runner.ts";
import { createOxlintLauncher } from "./parity-test-helpers.ts";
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

  it("finds the type-aware linter without pnpm's PATH", async () => {
    vi.stubEnv("PATH", path.dirname(process.execPath));
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });

    const result = await runOxlintOnGroup({
      cases: [
        makeCase("await-string", 'await "not a promise";', {
          kind: "invalid",
          rule: "typescript/await-thenable",
        }),
      ],
      eslintRuleId: "@typescript-eslint/await-thenable",
      typeAware: true,
    });

    expect(result).toEqual([{ verdict: "report" }]);
  });

  it("returns null for an unsupported rule option instead of crashing", async () => {
    const result = await runOxlintOnGroup({
      cases: [
        makeCase("unsupported-opt-case", "var x = 1;\n", {
          kind: "invalid",
          options: [{ nonexistentParityOption: true }],
        }),
      ],
      eslintRuleId: "no-var",
      typeAware: false,
    });

    expect(result).toBeNull();
  });

  it("reports rule diagnostics when options are valid", async () => {
    const result = await runOxlintOnGroup({
      cases: [
        makeCase("valid-const", "const x = 1;\n"),
        makeCase("invalid-var", "var x = 1;\n", { kind: "invalid" }),
      ],
      eslintRuleId: "no-var",
      typeAware: false,
    });

    expect(result).toEqual([
      { observedSourceMode: "module", verdict: "clean" },
      { observedSourceMode: "module", verdict: "report" },
    ]);
  });

  it("keeps parse-error above report and applies only valid markers to eligible rows", async () => {
    const oxlintBin = await createOxlintLauncher(
      PARSE_AND_REPORT_LAUNCHER,
      onTestFinished,
    );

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

  it("stages unnamed plain JavaScript using the resolved module, commonjs, or script extension", async () => {
    const rule = "no-implicit-globals";
    const result = await runOxlintOnGroup({
      cases: [
        makeCase("default-module", "var defaultMod = 1;\n", { rule }),
        makeCase("explicit-module", "var explicitMod = 1;\n", {
          rule,
          sourceType: "module",
        }),
        makeCase("explicit-commonjs", "var cjsVar = 1;\n", {
          rule,
          sourceType: "commonjs",
        }),
        makeCase("explicit-script", "var scriptVar = 1;\n", {
          kind: "invalid",
          rule,
          sourceType: "script",
        }),
      ],
      eslintRuleId: rule,
      typeAware: false,
    });

    expect(result).toEqual([
      { observedSourceMode: "module", verdict: "clean" },
      { observedSourceMode: "module", verdict: "clean" },
      { observedSourceMode: "commonjs", verdict: "clean" },
      { observedSourceMode: "script", verdict: "report" },
    ]);
  });

  it("throws when Oxlint omits a staged fixture from its linted file count", async () => {
    const rule = "unicorn/no-empty-file";
    await expect(
      runOxlintOnGroup({
        cases: [
          makeCase("mixed-case", "", {
            filename: "FILE.TS",
            kind: "invalid",
            rule,
          }),
          makeCase("lowercase-ok", "export const ok = 1;\n", {
            filename: "ok.ts",
            rule,
          }),
        ],
        eslintRuleId: rule,
        typeAware: false,
      }),
    ).rejects.toThrow("Oxlint linted 1 of 2 staged fixture files");
  });

  it("preserves HEAD staging suffixes for nonempty explicit filenames like fixture.vue", async () => {
    const rule = "no-implicit-globals";
    const result = await runOxlintOnGroup({
      cases: [
        makeCase("vue-no-mode", "var v = 1;\n", {
          filename: "fixture.vue",
          kind: "invalid",
          rule,
        }),
        makeCase("vue-module", "var v = 1;\n", {
          filename: "fixture.vue",
          rule,
          sourceType: "module",
        }),
      ],
      eslintRuleId: rule,
      typeAware: false,
    });

    expect(result).toEqual([
      { observedSourceMode: "script", verdict: "report" },
      { observedSourceMode: "module", verdict: "clean" },
    ]);
  });

  it("distinguishes missing plain-JS markers from ineligible fixtures without counting markers as rule reports", async () => {
    const result = await runOxlintOnGroup({
      cases: [
        makeCase(
          "suppressed-js",
          "/* oxlint-disable */\nexport const ok = 1;\n",
          { filename: "suppressed.js" },
        ),
        makeCase("plain-module-js", "export const ok = 1;\n", {
          filename: "plain.js",
        }),
        makeCase("ineligible-ts", "const ok = 1;\n", { filename: "typed.ts" }),
      ],
      eslintRuleId: "no-var",
      typeAware: false,
    });

    expect(result).toEqual([
      { observedSourceMode: "missing", verdict: "clean" },
      { observedSourceMode: "module", verdict: "clean" },
      { verdict: "clean" },
    ]);
  });

  it("reports typed diagnostics for a staged .js fixture resolved through tsconfig paths", async () => {
    const scratchDirectory = await mkdtemp(
      path.join(os.tmpdir(), "oxlint-parity-paths-"),
    );
    onTestFinished(async () =>
      rm(scratchDirectory, { force: true, recursive: true }),
    );
    const declarationPath = path.join(scratchDirectory, "non-thenable.d.ts");
    await writeFile(
      declarationPath,
      "export declare const value: number;\n",
      "utf-8",
    );

    const result = await runOxlintOnGroup({
      cases: [
        makeCase(
          "typed-js-paths",
          'import { value } from "parity-non-thenable";\nexport async function run() {\n  await value;\n}\n',
          {
            filename: "fixture.js",
            kind: "invalid",
            rule: "typescript/await-thenable",
          },
        ),
      ],
      compilerOptions: {
        module: "esnext",
        moduleResolution: "bundler",
        paths: {
          "parity-non-thenable": [declarationPath],
        },
      },
      eslintRuleId: "@typescript-eslint/await-thenable",
      typeAware: true,
    });

    expect(result).toEqual([{ verdict: "report" }]);
  });
});
