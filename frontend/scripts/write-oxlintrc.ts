import { randomUUID } from "node:crypto";
import { rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import migrate from "@oxlint/migrate";

import ESLINT_ONLY_RULES from "../eslint-config/eslint-only-rules.json" with { type: "json" };
import { policyConfigs } from "../eslint-config/policy.ts";

const JSON_INDENT = 2;
// These keys select files or hold rules. Alone, they have no effect.
const INERT_OVERRIDE_KEYS: ReadonlySet<string> = new Set([
  "files",
  "excludeFiles",
  "rules",
]);

const config = await migrate(policyConfigs, undefined, {
  typeAware: true,
  jsPlugins: false,
});
// The JSX filename rule below is in the native react plugin. No ESLint preset in the policy enables that plugin.
const plugins = config.plugins ?? [];
config.plugins = plugins.includes("react") ? plugins : [...plugins, "react"];
config.options = {
  ...config.options,
  reportUnusedDisableDirectives: "error",
  respectEslintDisableDirectives: false,
};
const overrides = config.overrides ?? [];
for (const block of [config, ...overrides]) {
  if (block.rules == null) {
    continue;
  }
  block.rules = Object.fromEntries(
    Object.entries(block.rules).filter(
      ([rule]) => !Object.hasOwn(ESLINT_ONLY_RULES, rule),
    ),
  );
}
config.overrides = [
  // An override without rules can still set env or globals. Keep it.
  ...overrides.filter(
    (override) =>
      Object.keys(override.rules ?? {}).length > 0 ||
      Object.keys(override).some((key) => !INERT_OVERRIDE_KEYS.has(key)),
  ),
  // No registered ESLint plugin provides this native rule. Routes stay exempt.
  {
    files: ["src/**/*.mod.tsx"],
    rules: {
      "react/jsx-filename-extension": [
        "error",
        {
          allow: "as-needed",
          extensions: [".tsx"],
          ignoreFilesWithoutCode: false,
        },
      ],
    },
  },
  {
    files: ["src/routes/**"],
    rules: { "react/jsx-filename-extension": "off" },
  },
];

const frontendDirectory = path.join(import.meta.dirname, "..");
const configPath = path.join(frontendDirectory, ".oxlintrc.json");
const temporaryPath = path.join(
  frontendDirectory,
  `.oxlintrc-${randomUUID()}.tmp`,
);
try {
  await writeFile(
    temporaryPath,
    `${JSON.stringify(config, null, JSON_INDENT)}\n`,
  );
  await rename(temporaryPath, configPath);
} finally {
  await rm(temporaryPath, { force: true });
}
