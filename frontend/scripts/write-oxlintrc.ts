import { randomUUID } from "node:crypto";
import { rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import migrate from "@oxlint/migrate";

import ESLINT_ONLY_RULES from "../eslint-config/eslint-only-rules.json" with { type: "json" };
import { policyConfigs } from "../eslint-config/policy.ts";

const JSON_INDENT = 2;

const config = await migrate(policyConfigs, undefined, {
  typeAware: true,
  jsPlugins: false,
});
// No registered ESLint plugin provides this native rule. Routes stay exempt.
const nativeOnlyOverrides = [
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
] satisfies NonNullable<typeof config.overrides>;
config.options = {
  ...config.options,
  reportUnusedDisableDirectives: "error",
  respectEslintDisableDirectives: false,
};
for (const block of [config, ...(config.overrides ?? [])]) {
  if (block.rules == null) {
    continue;
  }
  block.rules = Object.fromEntries(
    Object.entries(block.rules).filter(
      ([rule]) => !Object.hasOwn(ESLINT_ONLY_RULES, rule),
    ),
  );
  // The native rule takes no options. The ESLint rule sets fixable: false.
  const noFocusedTests = block.rules["vitest/no-focused-tests"];
  if (Array.isArray(noFocusedTests)) {
    block.rules["vitest/no-focused-tests"] = noFocusedTests[0];
  }
}
if (config.overrides != null) {
  // An override without rules can still set env or globals. Keep it.
  config.overrides = config.overrides.filter(
    (override) =>
      Object.keys(override.rules ?? {}).length > 0 ||
      Object.keys(override).some((key) => key !== "files" && key !== "rules"),
  );
}

config.overrides = [...(config.overrides ?? []), ...nativeOnlyOverrides];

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
