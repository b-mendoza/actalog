import path from "node:path";

import { describe, expect, it, onTestFinished, vi } from "vitest";

import {
  clean,
  createOxlintLauncher,
  observeReplay,
  runInProcessParity,
} from "./parity-test-helpers.ts";
import type { CapturedCase } from "./types.ts";

// These tests run real capture workers and linters as child processes.
const PARITY_TEST_TIMEOUT_MS = 30_000;
vi.setConfig({ testTimeout: PARITY_TEST_TIMEOUT_MS });

const FRONTEND_DIRECTORY = path.resolve(import.meta.dirname, "../..");
const REAL_OXLINT_BIN = path.join(
  FRONTEND_DIRECTORY,
  "node_modules/.bin/oxlint",
);
const QUOTED_REAL_OXLINT_BIN = REAL_OXLINT_BIN.replaceAll(
  "'",
  String.raw`'\''`,
);
const SINGLE_CASE_OXLINT_LAUNCHER = `#!/bin/sh\nexec '${QUOTED_REAL_OXLINT_BIN}' "$1" "$2" "$3" "$4" "$5/case-0"\n`;
const TWO_VALID_NO_VAR_FILES = {
  eslint: {
    "tests/lib/rules/no-var.js":
      'const { RuleTester } = require("eslint"); new RuleTester().run("no-var", {}, { valid: ["const first = 1;", "const second = 2;"], invalid: [] });',
  },
};
const PARSE_ERROR_WITHOUT_MARKER_LAUNCHER = `#!/bin/sh\nprintf '%s\\n' '{"diagnostics":[{"filename":"case-0/fixture.js"}],"number_of_files":1}'\n`;
const PLAIN_JS_MODULE_NO_VAR_FILES = {
  eslint: {
    "tests/lib/rules/no-var.js":
      'const { RuleTester } = require("eslint"); new RuleTester().run("no-var", {}, { valid: [{ filename: "fixture.js", code: "export const ok = 1;", languageOptions: { sourceType: "module" } }], invalid: [] });',
  },
};

const hashesOf = (cases: readonly CapturedCase[]) =>
  cases.map((item) => item.caseHash);

const NAMED_PLAIN_JS_HASHES = [
  "982f61fcf9648336",
  "b1c4a28d21c932ee",
  "0e953b763a69b924",
  "9c99a2d7ac965656",
  "ea2750493a0342c7",
  "2f3840e6d1ee1658",
];
const CJS_MODULE_HASHES = ["f167e2632c302b1e", "fb0b23b94804bea1"];
const REPLAY_SCOPE_SCENARIOS = [
  {
    comparedHashes: NAMED_PLAIN_JS_HASHES.slice(1),
    filesByPlugin: {
      eslint: {
        "tests/lib/rules/no-implicit-globals.js": `
          const { RuleTester } = require("eslint");
          new RuleTester().run("no-implicit-globals", {}, {
            valid: [
              { code: "var v = 1; await(1);", filename: "fixture.js", languageOptions: { sourceType: "module" } },
              { code: "var v = 1;", languageOptions: { sourceType: "module" } },
              { code: "var defaultModule = 1;" },
              { code: "var v = 1; await using handle = null;", filename: "fixture.js", languageOptions: { sourceType: "module" } },
              { code: "var v = 1; export {};", filename: "fixture.js", languageOptions: { sourceType: "module" } },
            ],
            invalid: [
              { code: "var v = 1; await(1);", filename: "fixture.js", languageOptions: { sourceType: "script" }, errors: [{ messageId: "globalVar" }] },
            ],
          });`,
      },
    },
    label:
      "skips a named plain-JS module case whose mode Oxlint cannot preserve while comparing unnamed module and script cases",
    outcomes: [
      [
        { observedSourceMode: "script", verdict: "report" },
        { observedSourceMode: "module", verdict: "clean" },
        { observedSourceMode: "module", verdict: "clean" },
        { observedSourceMode: "module", verdict: "clean" },
        { observedSourceMode: "module", verdict: "clean" },
        { observedSourceMode: "script", verdict: "report" },
      ],
    ],
    rawHashes: NAMED_PLAIN_JS_HASHES,
    ruleId: "no-implicit-globals",
    stagedGroups: [NAMED_PLAIN_JS_HASHES],
    uncovered: 0,
  },
  {
    comparedHashes: ["812d9f31720b0313"],
    filesByPlugin: {
      unicorn: {
        "test/no-empty-file.js":
          'const { RuleTester } = require("eslint"); new RuleTester().run("no-empty-file", {}, { valid: [], invalid: [{ filename: "empty.js", code: "", errors: [{ messageId: "no-empty-file" }] }] });',
      },
    },
    label:
      "compares an empty named .js fixture when ESLint verdicts match across observed script and baseline module modes",
    outcomes: [[{ observedSourceMode: "script", verdict: "report" }]],
    rawHashes: ["812d9f31720b0313"],
    ruleId: "unicorn/no-empty-file",
    stagedGroups: [["812d9f31720b0313"]],
    uncovered: 0,
  },
  {
    comparedHashes: [],
    filesByPlugin: {
      eslint: {
        "tests/lib/rules/no-var.js":
          'const { RuleTester } = require("eslint"); new RuleTester().run("no-var", {}, { valid: [{ filename: "fixture.cjs", code: "return 1;" }], invalid: [] });',
      },
    },
    label:
      "excludes a named .cjs fixture with omitted mode and top-level return from comparison",
    outcomes: [[{ observedSourceMode: "commonjs", verdict: "clean" }]],
    rawHashes: ["eb0a5d47f4db7844"],
    ruleId: "no-var",
    stagedGroups: [["eb0a5d47f4db7844"]],
    uncovered: 1,
  },
  {
    comparedHashes: [],
    filesByPlugin: {
      eslint: {
        "tests/lib/rules/no-var.js":
          'const { RuleTester } = require("eslint"); new RuleTester().run("no-var", {}, { valid: [{ filename: "fixture.cjs", code: "export {};", languageOptions: { sourceType: "module" } }, { filename: "omitted-mode.cjs", code: "export const ok = 1;" }], invalid: [] });',
      },
    },
    label:
      "excludes valid module cases that fail forced CommonJS parsing while observing commonjs mode",
    outcomes: [
      [
        { observedSourceMode: "commonjs", verdict: "parse-error" },
        { observedSourceMode: "commonjs", verdict: "parse-error" },
      ],
    ],
    rawHashes: CJS_MODULE_HASHES,
    ruleId: "no-var",
    stagedGroups: [CJS_MODULE_HASHES],
    uncovered: 1,
  },
  {
    comparedHashes: [],
    filesByPlugin: {
      eslint: {
        "tests/lib/rules/no-var.js":
          'const { RuleTester } = require("eslint"); new RuleTester().run("no-var", {}, { valid: [{ filename: "fixture.js", code: "/* oxlint-disable */\\nexport const ok = 1;", languageOptions: { sourceType: "module" } }], invalid: [] });',
      },
    },
    label:
      "excludes a staged .js fixture that suppresses the mode marker instead of comparing clean agreement",
    outcomes: [[{ observedSourceMode: "missing", verdict: "clean" }]],
    rawHashes: ["c22244c1d3de282f"],
    ruleId: "no-var",
    stagedGroups: [["c22244c1d3de282f"]],
    uncovered: 1,
  },
  {
    comparedHashes: ["0731d31adb851153"],
    filesByPlugin: {
      unicorn: {
        "test/no-empty-file.js":
          'const { RuleTester } = require("eslint"); new RuleTester().run("no-empty-file", {}, { valid: [{ filename: "ok.ts", code: "export const ok = 1;" }], invalid: [{ filename: "FILE.TS", code: "", errors: [{ messageId: "no-empty-file" }] }] });',
      },
    },
    label:
      "skips mixed-case recognized extensions before staging while comparing valid siblings",
    outcomes: [[{ verdict: "clean" }]],
    rawHashes: ["0731d31adb851153", "9b8ee70464b5069f"],
    ruleId: "unicorn/no-empty-file",
    stagedGroups: [["0731d31adb851153"]],
    uncovered: 0,
  },
  {
    comparedHashes: [],
    filesByPlugin: {
      unicorn: {
        "test/no-empty-file.js":
          'const { RuleTester } = require("eslint"); new RuleTester().run("no-empty-file", {}, { valid: [], invalid: [{ filename: "FILE.TS", code: "", errors: [{ messageId: "no-empty-file" }] }] });',
      },
    },
    label:
      "stages no group without failing when every case has a mixed-case extension",
    outcomes: [],
    rawHashes: ["9b8ee70464b5069f"],
    ruleId: "unicorn/no-empty-file",
    stagedGroups: [],
    uncovered: 1,
  },
] as const;

describe("oxlint-parity replay scope", () => {
  it.each(REPLAY_SCOPE_SCENARIOS)(
    "$label",
    async ({
      comparedHashes,
      filesByPlugin,
      outcomes,
      rawHashes,
      ruleId,
      stagedGroups,
      uncovered,
    }) => {
      const read = observeReplay();
      const report = await runInProcessParity({
        filesByPlugin,
        rules: { [ruleId]: "error" },
      });

      const observed = read();
      expect(report).toEqual(clean(uncovered));
      expect(hashesOf(observed.raw)).toEqual(rawHashes);
      expect(observed.groups.map((group) => hashesOf(group))).toEqual(
        stagedGroups,
      );
      expect(observed.outcomes).toEqual(outcomes);
      expect(hashesOf(observed.compared)).toEqual(comparedHashes);
    },
  );

  it("aborts when Oxlint lints fewer fixtures than staged", async () => {
    const oxlintBin = await createOxlintLauncher(
      SINGLE_CASE_OXLINT_LAUNCHER,
      onTestFinished,
    );

    const runPromise = runInProcessParity({
      filesByPlugin: TWO_VALID_NO_VAR_FILES,
      oxlintBin,
      rules: { "no-var": "error" },
    });

    await expect(runPromise).rejects.toThrow("Oxlint runner failed for no-var");
    await expect(runPromise).rejects.toThrow(
      "Oxlint linted 1 of 2 staged fixture files",
    );
  });

  it("excludes a plain-JS fixture when Oxlint returns a parse error without a mode marker", async () => {
    const oxlintBin = await createOxlintLauncher(
      PARSE_ERROR_WITHOUT_MARKER_LAUNCHER,
      onTestFinished,
    );
    const read = observeReplay();

    const report = await runInProcessParity({
      filesByPlugin: PLAIN_JS_MODULE_NO_VAR_FILES,
      oxlintBin,
      rules: { "no-var": "error" },
    });

    const observed = read();
    expect(report).toEqual(clean(1));
    expect(hashesOf(observed.raw)).toEqual(["974313445817d06c"]);
    expect(observed.groups.map((group) => hashesOf(group))).toEqual([
      ["974313445817d06c"],
    ]);
    expect(observed.outcomes).toEqual([
      [{ observedSourceMode: "missing", verdict: "parse-error" }],
    ]);
    expect(observed.compared).toEqual([]);
  });
});
