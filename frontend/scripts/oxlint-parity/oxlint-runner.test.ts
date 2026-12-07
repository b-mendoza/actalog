import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import process from "node:process";

import { describe, expect, it, onTestFinished, vi } from "vitest";

import { runOxlintOnGroup } from "./oxlint-runner.ts";

const sourceModePlugin = vi.hoisted(() => ({ path: null as string | null }));

vi.mock(import("./oxlint-source-mode.ts"), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    buildSourceModeOxlintConfig: (tracker) => {
      const config = original.buildSourceModeOxlintConfig(tracker);
      return sourceModePlugin.path == null || !("jsPlugins" in config)
        ? config
        : { ...config, jsPlugins: [sourceModePlugin.path] };
    },
  };
});

describe("oxlint runner", () => {
  it("reports a marker plugin load failure as a runner error", async () => {
    const directory = await mkdtemp(
      path.join(os.tmpdir(), "oxlint-parity-missing-plugin-"),
    );
    sourceModePlugin.path = path.join(directory, "missing-source-mode.ts");
    onTestFinished(async () => {
      sourceModePlugin.path = null;
      await rm(directory, { force: true, recursive: true });
    });

    const result = await runOxlintOnGroup({
      cases: [
        {
          caseHash: "module-export",
          code: "export const ok = 1;\n",
          filename: "fixture.js",
          hasCustomParser: false,
          kind: "valid" as const,
          options: [],
          rule: "no-var",
        },
      ],
      eslintRuleId: "no-var",
      options: [],
      oxlintRuleId: "no-var",
      typeAware: false,
    });

    expect(result.status).toBe("error");
    expect(result.errorMessage).toContain("Failed to load JS plugin");
  });

  it("finds the type-aware linter without pnpm's PATH", async () => {
    vi.stubEnv("PATH", path.dirname(process.execPath));
    const testCase = {
      caseHash: "await-string",
      code: 'await "not a promise";',
      hasCustomParser: false,
      kind: "invalid" as const,
      options: [],
      rule: "typescript/await-thenable",
    };

    const result = await runOxlintOnGroup({
      cases: [testCase],
      options: testCase.options,
      oxlintRuleId: testCase.rule,
      typeAware: true,
    });

    expect(result.status).toBe("ok");
    expect(result.reportedHashes.has(testCase.caseHash)).toBe(true);
  });

  it("isolates an unsupported rule option as a reported status instead of crashing", async () => {
    const testCase = {
      caseHash: "unsupported-opt-case",
      code: "var x = 1;\n",
      hasCustomParser: false,
      kind: "invalid" as const,
      options: [{ nonexistentParityOption: true }],
      rule: "no-var",
    };

    const result = await runOxlintOnGroup({
      cases: [testCase],
      options: testCase.options,
      oxlintRuleId: "no-var",
      typeAware: false,
    });

    expect(result.status).toBe("unsupported-option");
    expect(result.errorMessage ?? "").toContain("no-var");
    expect(result.reportedHashes.size).toBe(0);
  });

  it("reports rule diagnostics when options are valid", async () => {
    const validCase = {
      caseHash: "valid-const",
      code: "const x = 1;\n",
      hasCustomParser: false,
      kind: "valid" as const,
      options: [],
      rule: "no-var",
    };
    const invalidCase = {
      caseHash: "invalid-var",
      code: "var x = 1;\n",
      hasCustomParser: false,
      kind: "invalid" as const,
      options: [],
      rule: "no-var",
    };

    const result = await runOxlintOnGroup({
      cases: [validCase, invalidCase],
      options: [],
      oxlintRuleId: "no-var",
      typeAware: false,
    });

    expect(result.status).toBe("ok");
    expect(result.reportedHashes.has("valid-const")).toBe(false);
    expect(result.reportedHashes.has("invalid-var")).toBe(true);
  });

  it("stages unnamed plain JavaScript using the resolved module, commonjs, or script extension", async () => {
    const cases = [
      {
        caseHash: "default-module",
        code: "var defaultMod = 1;\n",
        hasCustomParser: false,
        kind: "valid" as const,
        options: [],
        rule: "no-implicit-globals",
      },
      {
        caseHash: "explicit-module",
        code: "var explicitMod = 1;\n",
        hasCustomParser: false,
        kind: "valid" as const,
        options: [],
        rule: "no-implicit-globals",
        sourceType: "module" as const,
      },
      {
        caseHash: "explicit-commonjs",
        code: "var cjsVar = 1;\n",
        hasCustomParser: false,
        kind: "valid" as const,
        options: [],
        rule: "no-implicit-globals",
        sourceType: "commonjs" as const,
      },
      {
        caseHash: "explicit-script",
        code: "var scriptVar = 1;\n",
        hasCustomParser: false,
        kind: "invalid" as const,
        options: [],
        rule: "no-implicit-globals",
        sourceType: "script" as const,
      },
    ];

    const result = await runOxlintOnGroup({
      cases,
      options: [],
      oxlintRuleId: "no-implicit-globals",
      typeAware: false,
    });

    expect(result.status).toBe("ok");
    expect(result.reportedHashes.has("default-module")).toBe(false);
    expect(result.reportedHashes.has("explicit-module")).toBe(false);
    expect(result.reportedHashes.has("explicit-commonjs")).toBe(false);
    expect(result.reportedHashes.has("explicit-script")).toBe(true);
  });

  it("returns an error when Oxlint omits a staged fixture from its linted file count", async () => {
    const result = await runOxlintOnGroup({
      cases: [
        {
          caseHash: "mixed-case",
          code: "",
          filename: "FILE.TS",
          hasCustomParser: false,
          kind: "invalid" as const,
          options: [],
          rule: "unicorn/no-empty-file",
        },
        {
          caseHash: "lowercase-ok",
          code: "export const ok = 1;\n",
          filename: "ok.ts",
          hasCustomParser: false,
          kind: "valid" as const,
          options: [],
          rule: "unicorn/no-empty-file",
        },
      ],
      options: [],
      oxlintRuleId: "unicorn/no-empty-file",
      typeAware: false,
    });

    expect(result.status).toBe("error");
    expect(result.errorMessage).toContain(
      "Oxlint linted 1 of 2 staged fixture files",
    );
  });

  it("preserves HEAD staging suffixes for nonempty explicit filenames like fixture.vue", async () => {
    const result = await runOxlintOnGroup({
      cases: [
        {
          caseHash: "vue-no-mode",
          code: "var v = 1;\n",
          filename: "fixture.vue",
          hasCustomParser: false,
          kind: "invalid" as const,
          options: [],
          rule: "no-implicit-globals",
        },
        {
          caseHash: "vue-module",
          code: "var v = 1;\n",
          filename: "fixture.vue",
          hasCustomParser: false,
          kind: "valid" as const,
          options: [],
          rule: "no-implicit-globals",
          sourceType: "module" as const,
        },
      ],
      options: [],
      oxlintRuleId: "no-implicit-globals",
      typeAware: false,
    });

    expect(result.status).toBe("ok");
    expect(result.reportedHashes.has("vue-no-mode")).toBe(true);
    expect(result.reportedHashes.has("vue-module")).toBe(false);
    expect(result.observedSourceModes.get("vue-no-mode")).toBe("script");
    expect(result.observedSourceModes.get("vue-module")).toBe("module");
  });

  it("distinguishes missing plain-JS markers from ineligible fixtures without counting markers as rule reports", async () => {
    const result = await runOxlintOnGroup({
      cases: [
        {
          caseHash: "suppressed-js",
          code: "/* oxlint-disable */\nexport const ok = 1;\n",
          filename: "suppressed.js",
          hasCustomParser: false,
          kind: "valid" as const,
          options: [],
          rule: "no-var",
        },
        {
          caseHash: "plain-module-js",
          code: "export const ok = 1;\n",
          filename: "plain.js",
          hasCustomParser: false,
          kind: "valid" as const,
          options: [],
          rule: "no-var",
        },
        {
          caseHash: "ineligible-ts",
          code: "const ok = 1;\n",
          filename: "typed.ts",
          hasCustomParser: false,
          kind: "valid" as const,
          options: [],
          rule: "no-var",
        },
      ],
      options: [],
      oxlintRuleId: "no-var",
      typeAware: false,
    });

    expect(result.status).toBe("ok");
    expect(result.reportedHashes.size).toBe(0);
    expect(result.observedSourceModes.get("suppressed-js")).toBe("missing");
    expect(result.observedSourceModes.get("plain-module-js")).toBe("module");
    expect(result.observedSourceModes.has("ineligible-ts")).toBe(false);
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
    const fixtureTsconfigBase = JSON.stringify({
      compilerOptions: {
        esModuleInterop: true,
        module: "esnext",
        moduleResolution: "bundler",
        noEmit: true,
        paths: {
          "parity-non-thenable": [declarationPath],
        },
        skipLibCheck: true,
        strict: true,
        target: "es2022",
      },
    });
    const testCase = {
      caseHash: "typed-js-paths",
      code: 'import { value } from "parity-non-thenable";\nexport async function run() {\n  await value;\n}\n',
      filename: "fixture.js",
      hasCustomParser: false,
      kind: "invalid" as const,
      options: [],
      rule: "typescript/await-thenable",
    };

    const result = await runOxlintOnGroup({
      cases: [testCase],
      defaultTs: true,
      eslintRuleId: "@typescript-eslint/await-thenable",
      fixtureTsconfigBase,
      options: [],
      oxlintRuleId: "typescript/await-thenable",
      typeAware: true,
    });

    expect(result.status).toBe("ok");
    expect(result.parseErrorHashes.size).toBe(0);
    expect(result.reportedHashes.has("typed-js-paths")).toBe(true);
    expect(result.reportedHashes.size).toBe(1);
  });
});
