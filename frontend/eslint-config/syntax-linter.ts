import path from "node:path";

import { ESLint } from "eslint";

export const CONFIG_LOAD_TIMEOUT_MS = 30_000;

export const createSyntaxLinter = (ruleIds: ReadonlySet<string>): ESLint => {
  const cwd = path.join(import.meta.dirname, "..");
  return new ESLint({
    cwd,
    overrideConfigFile: path.join(cwd, "eslint.config.ts"),
    // Virtual paths need no TypeScript project for syntax checks.
    overrideConfig: {
      languageOptions: { parserOptions: { projectService: false } },
    },
    ruleFilter: ({ ruleId }) => ruleIds.has(ruleId),
  });
};
