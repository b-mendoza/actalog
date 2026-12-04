import process from "node:process";

import { ESLint } from "eslint";

import { PLUGIN_NAMES } from "../eslint-config/constants.ts";

const RULE_ID = `${PLUGIN_NAMES.Actalog}/require-colocated-test`;

// The rule reads other files. The ESLint cache checks only the linted file and its configuration.
const eslint = new ESLint({
  cache: false,
  ruleFilter: ({ ruleId }) => ruleId === RULE_ID,
  // The rule reads file names only, so this pass needs no type information.
  overrideConfig: {
    languageOptions: { parserOptions: { projectService: false } },
  },
});
// The rule checks only test files under src/. Other files would add parse time and no checks.
const results = await eslint.lintFiles(["src/**/*.test.{ts,tsx}"]);
const formatter = await eslint.loadFormatter();
process.stdout.write(await formatter.format(results));
if (results.some((result) => result.errorCount + result.warningCount > 0)) {
  process.exitCode = 1;
}
