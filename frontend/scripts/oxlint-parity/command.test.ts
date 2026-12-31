import path from "node:path";

import { describe, expect as vitestExpect, it, vi } from "vitest";

import { PLUGIN_ADAPTERS } from "./adapters.ts";
import { runParityCommand } from "./parity-test-helpers.ts";
import type { AcceptedDifferences, SourceEntry } from "./types.ts";

// These tests run the real CLI entry, capture workers, and linters in child processes.
const PARITY_TEST_TIMEOUT_MS = 30_000;
vi.setConfig({ testTimeout: PARITY_TEST_TIMEOUT_MS });

const QUOTED_OXLINT = path
  .resolve(import.meta.dirname, "../../node_modules/.bin/oxlint")
  .replaceAll("'", String.raw`'\''`);
const SINGLE_CASE_LAUNCHER = `#!/bin/sh\nexec '${QUOTED_OXLINT}' "$1" "$2" "$3" "$4" "$5/case-0"\n`;
const TERMINATION_DETAIL = "fatal: simulated oxlint termination";

const ELIGIBILITY_CASE_COUNT = 7;
const APPROVAL_CASE_COUNT = 7;
const SHORTFALL_CASE_COUNT = 3;
const OPTION_CASE_COUNT = 2;
const IMPORT_CASE_COUNT = 5;
const SETTINGS_PIN = 2;
const TYPED_CASE_COUNT = 9;

const NO_VAR_MISS_CODE = "/* oxlint-disable no-var */ var m = 1;";
const NO_VAR_MISS_HASH = "dc026e62504b6027";
const NO_VAR_FP_CODE = '/* eslint no-var: "off" */ var x = 1;';
const NO_VAR_FP_HASH = "5ccf250e1b75ee28";
const EQEQEQ_MISS_CODE = "/* oxlint-disable eqeqeq */ x == y;";
const EQEQEQ_MISS_HASH = "f685176a0b0ed3cb";

const NO_VAR_FILE = "tests/lib/rules/no-var.js";
const EQEQEQ_FILE = "tests/lib/rules/eqeqeq.js";
const ANCHOR_FILE = "__tests__/src/rules/anchor-has-content.spec.js";
const TYPED_RULE_DIR = "packages/eslint-plugin/tests/rules/await-thenable";
const NO_VAR_RULES = { "no-var": "error" };
const JSX_OPTIONS = { parserOptions: { ecmaFeatures: { jsx: true } } };

const SOURCE_LINE_RE = /^\[.+\] ensuring upstream source\.\.\.$/gmv;
const REPORT_LINE_RE =
  /^(?:MISS:|FALSE POSITIVE:|PINNED DROP:|Stale accepted-difference entries:|Rules with zero matching-option coverage:)/mv;
const TYPED_MISS_MATCHERS = ["mts", "cts", "js", "jsx", "mjs", "cjs"].map(
  (extension): unknown => {
    const pattern = String.raw`^MISS: typescript/await-thenable \[[0-9a-f]{16}\] opts=\[\] fixture\.${extension} "`;
    return vitestExpect.stringMatching(new RegExp(pattern, "v"));
  },
);
const CLEAN_EFFECTS = { cacheIntact: true, signal: null, staging: [] };
const CLEAN_SUMMARY = [
  "Stale accepted-difference entries: 0",
  "Rules with zero matching-option coverage: 0",
];

const ruleSuite = (valid: readonly unknown[], invalid: readonly unknown[]) =>
  `const { RuleTester } = require("eslint"); new RuleTester().run("rule", {}, { valid: ${JSON.stringify(valid)}, invalid: ${JSON.stringify(invalid)} });`;

const oxlintTerminationLauncher = (termination: string) => String.raw`#!/bin/sh
'${QUOTED_OXLINT}' "$@"
status=$?
if [ "$status" -ne 0 ]; then exit "$status"; fi
printf '%s\n' '${TERMINATION_DETAIL}' >&2
${termination}`;

const noVariableEligibilitySuite = `const { RuleTester } = require("eslint");
new RuleTester().run("rule", {}, { valid: [], invalid: [
  { code: "/* oxlint-disable no-var */ var m = 1;", filename: "file.mjs", languageOptions: { parser: "custom" } },
  { code: "/* oxlint-disable no-var */ var a = 1n;", languageOptions: { ecmaVersion: 2018 } },
  "/* oxlint-disable no-var */ var y = 1;",
  { code: "/* oxlint-disable no-var */ var m = 1;", filename: "file.mjs", languageOptions: { ecmaVersion: 2015 } },
  "/* oxlint-disable no-var */ var a = 1n;",
  "var control = 1;",
  { code: "/* oxlint-disable no-var */ var z;", languageOptions: { parser: "custom" } },
] });`;
const eslintOffNoVariableSuite = ruleSuite([NO_VAR_FP_CODE], []);
const eqeqeqAlwaysOptionSuite = `const { RuleTester } = require("eslint");
new RuleTester().run("eqeqeq", {}, { valid: [], invalid: [
  { code: ${JSON.stringify(EQEQEQ_MISS_CODE)}, options: ["always"] },
  { code: "/* oxlint-disable eqeqeq */ x == z;", options: ["always"] },
] });`;
const noRedeclareMixedOptionsSuite = `const { RuleTester } = require("eslint");
new RuleTester().run("no-redeclare", {}, { valid: ["var a; var a;"], invalid: [
  "const b = 1;",
  { code: "var c;", options: [{ nonexistentParityOption: true }] },
] });`;
const approvedNoVariableSuite = ruleSuite(
  [NO_VAR_FP_CODE],
  [{ code: NO_VAR_MISS_CODE, filename: "file.mjs" }],
);
const anchorContentSuite = ruleSuite(
  [{ code: "<a>Text</a>;", languageOptions: JSX_OPTIONS }],
  [],
);
const largeCaptureEqeqeqSuite = String.raw`const { RuleTester } = require("eslint");
new RuleTester().run("eqeqeq", {}, {
  valid: [{ code: "/* " + "a".repeat(1_500_000) + " */\ntypeof x == 'string';", options: ["smart"] }],
  invalid: [],
});`;
const singleConstSuite = ruleSuite(["const ok = 1;"], []);
const lateErrorSuite = `${singleConstSuite} throw new Error("after capture");`;
const eqeqeqSingleAlwaysSuite = ruleSuite(
  [],
  [{ code: EQEQEQ_MISS_CODE, options: ["always"] }],
);
const coercionOptionsSuite = `const { RuleTester } = require("eslint");
new RuleTester().run("no-implicit-coercion", {}, { valid: [], invalid: [
  { code: "/* oxlint-disable no-implicit-coercion */ const a = !!foo;", options: [{ boolean: true, number: true }] },
] });`;
const importFirstFixturePathSuite = String.raw`import { RuleTester } from "eslint";
new RuleTester().run("first", {}, {
  valid: [{ code: 'import a from "./a"; statement();', settings: { "import-x/resolver": "webpack" } }],
  invalid: [{ code: '/* oxlint-disable import/first */ statement(); import "./module";', filename: "test\\fixtures\\example.js" }],
});`;
const importNoDuplicatesResolverSuite = `import { RuleTester } from "eslint";
new RuleTester().run("no-duplicates", {}, { valid: ['import a from "./a";'], invalid: [
  { code: '/* oxlint-disable import/no-duplicates */ import a from "./dup"; import b from "./dup";', settings: { "import-x/resolver": "webpack" } },
  { code: '/* oxlint-disable import/no-duplicates */ import x from "./dup2"; import y from "./dup2";', settings: { "import-x/resolver-next": [] } },
] });`;
const noUndefGlobalsSuite = ruleSuite(
  [{ code: "void foo;", languageOptions: { globals: { foo: "readonly" } } }],
  ["void foo;"],
);
const altTextSettingsSuite = `const { RuleTester } = require("eslint");
new RuleTester().run("alt-text", {}, {
  valid: [{ code: "<Picture />;", languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } } }],
  invalid: [{ code: "<Picture />;", languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } }, settings: { "jsx-a11y-x": { components: { Picture: "img" } } } }],
});`;
const typedPrimarySuite = `import { RuleTester } from "@typescript-eslint/rule-tester";
import { visitorKeys } from "@typescript-eslint/visitor-keys";
if (visitorKeys.Program.join("").length === 0) throw new Error("missing keys");
new RuleTester().run("await-thenable", {}, { valid: [], invalid: [
  { filename: "fixture.mts", code: '/* oxlint-disable typescript/await-thenable */ declare global { var parityNonThenable: number; } export async function run() { await "not a promise"; }' },
  { filename: "fixture.cts", code: "/* oxlint-disable typescript/await-thenable */ export async function run() { await 1; }" },
  { filename: "fixture.js", code: "/* oxlint-disable typescript/await-thenable */ async function run() { await parityNonThenable; }" },
] });`;
const typedSecondarySuite = `import { RuleTester } from "@typescript-eslint/rule-tester";
new RuleTester().run("await-thenable", {}, { valid: [], invalid: [
  { filename: "fixture.jsx", code: "/* oxlint-disable typescript/await-thenable */ async function run() { await 1; return <div />; }" },
  { filename: "fixture.mjs", code: "/* oxlint-disable typescript/await-thenable */ export async function run() { await 1; }" },
  { filename: "fixture.cjs", code: "/* oxlint-disable typescript/await-thenable */ async function run() { await 1; } module.exports = { run };" },
  { filename: "control.js", code: "async function run() { await parityNonThenable; }" },
  { filename: "control.cts", code: "export async function run() { await 2; }" },
  { filename: "old.cts", code: "/* oxlint-disable typescript/await-thenable */ export async function run() { await 3; }", languageOptions: { ecmaVersion: 2018 } },
] });`;
const typedHelperModule = `import { RuleTester } from "@typescript-eslint/rule-tester";
new RuleTester().run("await-thenable", {}, { valid: [], invalid: [
  { filename: "unexpected.mts", code: "/* oxlint-disable typescript/await-thenable */ export async function run() { await 4; }" },
] });`;
const twoConstSuite = ruleSuite(["const first = 1;", "const second = 2;"], []);
const workerExitTwoSource =
  'process.stdout.write("[]"); process.stderr.write("worker boom"); process.exit(2);';
const workerNoisyStdoutSource = 'process.stdout.write("unexpected noise");';

const ELIGIBILITY_ENTRIES: AcceptedDifferences["entries"] = [
  { caseHashes: [NO_VAR_MISS_HASH], reason: "wrong rule", rule: "other" },
  { caseHashes: ["old"], reason: "wrong hash", rule: "no-var" },
];
const APPROVAL_ENTRIES: AcceptedDifferences["entries"] = [
  {
    caseHashes: ["stale", NO_VAR_MISS_HASH, NO_VAR_FP_HASH],
    reason: "first no-var reason",
    rule: "no-var",
  },
  { caseHashes: [EQEQEQ_MISS_HASH], reason: "approved eqeqeq", rule: "eqeqeq" },
  { caseHashes: ["old"], reason: "inactive reason", rule: "react/inactive" },
  { caseHashes: ["stale"], reason: "second no-var reason", rule: "no-var" },
];

const REPORT_CASES = [
  [
    "reports unapproved misses once in first eligible order before a pin shortfall",
    {
      entries: ELIGIBILITY_ENTRIES,
      exitCode: 1,
      files: { eslint: { [NO_VAR_FILE]: noVariableEligibilitySuite } },
      pinnedCounts: { eslint: ELIGIBILITY_CASE_COUNT, "react-hooks": 1 },
      rules: NO_VAR_RULES,
      stdout: [
        `MISS: no-var [${NO_VAR_MISS_HASH}] opts=[] file.mjs ${JSON.stringify(NO_VAR_MISS_CODE)}`,
        vitestExpect.stringMatching(
          /^MISS: no-var \[[0-9a-f]{16}\] opts=\[\] "\/\* oxlint-disable no-var \*\/ var y = 1;"$/v,
        ),
        vitestExpect.stringMatching(
          /^MISS: no-var \[[0-9a-f]{16}\] opts=\[\] "\/\* oxlint-disable no-var \*\/ var a = 1n;"$/v,
        ),
        "PINNED DROP: react-hooks captured 0 < pinned 1",
        "Stale accepted-difference entries: 2",
        `  STALE ENTRY: other [${NO_VAR_MISS_HASH}] wrong rule`,
        "  STALE ENTRY: no-var [old] wrong hash",
        "Rules with zero matching-option coverage: 0",
      ],
    },
  ],
  [
    "fails on a false positive alone",
    {
      exitCode: 1,
      files: { eslint: { [NO_VAR_FILE]: eslintOffNoVariableSuite } },
      pinnedCounts: { eslint: 1 },
      rules: NO_VAR_RULES,
      stdout: [
        `FALSE POSITIVE: no-var [${NO_VAR_FP_HASH}] opts=[] ${JSON.stringify(NO_VAR_FP_CODE)}`,
        ...CLEAN_SUMMARY,
      ],
    },
  ],
  [
    "passes cached approvals and reports only stale reasons and uncovered rules",
    {
      absentAdapter: "react-hooks",
      entries: APPROVAL_ENTRIES,
      exitCode: 0,
      files: {
        eslint: {
          [EQEQEQ_FILE]: eqeqeqAlwaysOptionSuite,
          "tests/lib/rules/no-redeclare.js": noRedeclareMixedOptionsSuite,
          [NO_VAR_FILE]: approvedNoVariableSuite,
        },
        "jsx-a11y-x": { [ANCHOR_FILE]: anchorContentSuite },
      },
      pinnedCounts: { eslint: APPROVAL_CASE_COUNT, "jsx-a11y-x": 1 },
      rules: {
        eqeqeq: ["error", "smart"],
        "jsx-a11y/anchor-has-content": [
          "error",
          { components: ["Tab", "Pill"] },
        ],
        "no-redeclare": "error",
        "no-var": "error",
        "react/jsx-filename-extension": "error",
      },
      stdout: [
        "Stale accepted-difference entries: 3",
        "  STALE ENTRY: no-var [stale] first no-var reason",
        "  STALE ENTRY: react/inactive [old] inactive reason",
        "  STALE ENTRY: no-var [stale] second no-var reason",
        "Rules with zero matching-option coverage: 2",
      ],
    },
  ],
  [
    "covers smart equality and fails on raw pin shortfalls after a large capture",
    {
      exitCode: 1,
      files: {
        eslint: {
          [EQEQEQ_FILE]: largeCaptureEqeqeqSuite,
          [NO_VAR_FILE]: singleConstSuite,
        },
        "jsx-a11y-x": {},
      },
      pinnedCounts: {
        eslint: SHORTFALL_CASE_COUNT,
        "jsx-a11y-x": 1,
        "react-hooks": 1,
      },
      rules: {
        eqeqeq: ["error", "smart"],
        "jsx-a11y/anchor-has-content": ["error", { components: ["Tab"] }],
        "no-var": "error",
      },
      stdout: [
        "PINNED DROP: eslint captured 2 < pinned 3",
        "PINNED DROP: jsx-a11y-x captured 0 < pinned 1",
        "PINNED DROP: react-hooks captured 0 < pinned 1",
        ...CLEAN_SUMMARY,
      ],
    },
  ],
  [
    "matches reordered options and keeps an enabled override after off",
    {
      exitCode: 1,
      files: {
        eslint: {
          [EQEQEQ_FILE]: eqeqeqSingleAlwaysSuite,
          "tests/lib/rules/no-implicit-coercion.js": coercionOptionsSuite,
        },
      },
      overrides: [
        { files: ["**/*.ts"], rules: { eqeqeq: ["warn", "always"] } },
        { files: ["**/*.tsx"], rules: { eqeqeq: "off" } },
      ],
      pinnedCounts: { eslint: OPTION_CASE_COUNT },
      rules: {
        eqeqeq: ["error", "smart"],
        "no-implicit-coercion": ["error", { number: true, boolean: true }],
      },
      stdout: [
        `MISS: eqeqeq [${EQEQEQ_MISS_HASH}] opts=["always"] ${JSON.stringify(EQEQEQ_MISS_CODE)}`,
        vitestExpect.stringMatching(
          /^MISS: no-implicit-coercion \[[0-9a-f]{16}\] opts=\[\{"boolean":true,"number":true\}\] "\/\* oxlint-disable no-implicit-coercion \*\/ const a = !!foo;"$/v,
        ),
        ...CLEAN_SUMMARY,
      ],
    },
  ],
  [
    "skips resolver-dependent duplicates and fixture paths but compares ordinary imports",
    {
      exitCode: 0,
      files: {
        "import-x": {
          "test/rules/first.spec.ts": importFirstFixturePathSuite,
          "test/rules/no-duplicates.spec.ts": importNoDuplicatesResolverSuite,
        },
      },
      pinnedCounts: { "import-x": IMPORT_CASE_COUNT },
      rules: { "import/first": "error", "import/no-duplicates": "error" },
      stdout: CLEAN_SUMMARY,
    },
  ],
  [
    "compares identical code with its own globals and component settings",
    {
      exitCode: 0,
      files: {
        eslint: { "tests/lib/rules/no-undef.js": noUndefGlobalsSuite },
        "jsx-a11y-x": {
          "__tests__/src/rules/alt-text.spec.js": altTextSettingsSuite,
        },
      },
      pinnedCounts: { eslint: SETTINGS_PIN, "jsx-a11y-x": SETTINGS_PIN },
      rules: { "jsx-a11y/alt-text": "error", "no-undef": "error" },
      stdout: CLEAN_SUMMARY,
    },
  ],
  [
    "reports nested typed misses across six extensions but skips edition-bound cases",
    {
      exitCode: 1,
      files: {
        "typescript-eslint": {
          [`${TYPED_RULE_DIR}/b.test.ts`]: typedSecondarySuite,
          [`${TYPED_RULE_DIR}/a.test.ts`]: typedPrimarySuite,
          [`${TYPED_RULE_DIR}/helper.ts`]: typedHelperModule,
        },
      },
      pinnedCounts: { "typescript-eslint": TYPED_CASE_COUNT },
      rules: { "typescript/await-thenable": "error" },
      stdout: [...TYPED_MISS_MATCHERS, ...CLEAN_SUMMARY],
    },
  ],
] as const;

const STAGED_CONST_INPUT = {
  files: { eslint: { [NO_VAR_FILE]: twoConstSuite } },
  rules: NO_VAR_RULES,
};

const ABORT_CASES = [
  [
    "aborts after real Oxlint JSON followed by exit code 2",
    {
      ...STAGED_CONST_INPUT,
      expectedStderr: ["no-var", TERMINATION_DETAIL, "exit code 2"],
      oxlintLauncher: oxlintTerminationLauncher("exit 2"),
    },
  ],
  [
    "aborts after real Oxlint JSON followed by SIGTERM",
    {
      ...STAGED_CONST_INPUT,
      expectedStderr: ["no-var", TERMINATION_DETAIL, "signal SIGTERM"],
      oxlintLauncher: oxlintTerminationLauncher("kill -TERM $$"),
    },
  ],
  [
    "aborts when Oxlint lints only one of two staged files",
    {
      ...STAGED_CONST_INPUT,
      expectedStderr: ["no-var", "1 of 2"],
      oxlintLauncher: SINGLE_CASE_LAUNCHER,
    },
  ],
  [
    "rejects a short source digest",
    {
      expectedStderr: ["sha256"],
      files: {},
      rules: {},
      sources: [
        { id: "eslint", ref: "one", repo: "example/source", sha256: "abc" },
      ] satisfies readonly SourceEntry[],
    },
  ],
  [
    "aborts if an upstream file throws after capture",
    {
      expectedStderr: ["Capture worker exited", "after capture"],
      files: { eslint: { [NO_VAR_FILE]: lateErrorSuite } },
      rules: NO_VAR_RULES,
    },
  ],
  [
    "rejects worker exit 2 despite valid output",
    {
      expectedStderr: ["code 2", "worker boom"],
      files: { eslint: { [NO_VAR_FILE]: workerExitTwoSource } },
      rules: NO_VAR_RULES,
    },
  ],
  [
    "rejects noise before the worker result",
    {
      expectedStderr: ["SyntaxError", "unexpected noise"],
      files: { eslint: { [NO_VAR_FILE]: workerNoisyStdoutSource } },
      rules: NO_VAR_RULES,
    },
  ],
] as const;

describe.concurrent("oxlint-parity CLI command", () => {
  describe("reports", () => {
    it.for(REPORT_CASES)("%s", async ([, spec], { expect, onTestFinished }) => {
      const { stderr, stdout, ...actual } = await runParityCommand({
        accepted: {
          entries: "entries" in spec ? spec.entries : [],
          pinnedCounts: spec.pinnedCounts,
        },
        config: {
          rules: spec.rules,
          ...("overrides" in spec && { overrides: spec.overrides }),
        },
        files: spec.files,
        onCleanup: onTestFinished,
      });

      const expectedSources: string[] = [];
      for (const { id } of PLUGIN_ADAPTERS) {
        if (Object.hasOwn(spec.files, id)) {
          expectedSources.push(`[${id}] ensuring upstream source...`);
        }
      }
      const hasAbsentAdapterLog =
        "absentAdapter" in spec && stderr.includes(`[${spec.absentAdapter}]`);

      expect(actual).toEqual({ ...CLEAN_EFFECTS, code: spec.exitCode });
      expect(stdout.split("\n")).toEqual([...spec.stdout, ""]);
      expect(stderr.match(SOURCE_LINE_RE)).toEqual(expectedSources);
      expect(hasAbsentAdapterLog).toBe(false);
      expect(stderr).not.toMatch(REPORT_LINE_RE);
    });
  });

  describe("aborts", () => {
    it.for(ABORT_CASES)("%s", async ([, spec], { expect, onTestFinished }) => {
      const { stderr, ...actual } = await runParityCommand({
        accepted: { entries: [], pinnedCounts: {} },
        config: { rules: spec.rules },
        files: spec.files,
        onCleanup: onTestFinished,
        ...("oxlintLauncher" in spec && {
          oxlintLauncher: spec.oxlintLauncher,
        }),
        ...("sources" in spec && { sources: spec.sources }),
      });

      const missingStderr: string[] = [];
      for (const part of spec.expectedStderr) {
        if (!stderr.includes(part)) {
          missingStderr.push(part);
        }
      }

      expect(actual).toEqual({ ...CLEAN_EFFECTS, code: 1, stdout: "" });
      expect(missingStderr).toEqual([]);
      expect(stderr).not.toMatch(REPORT_LINE_RE);
    });
  });
});
