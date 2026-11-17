import { access, copyFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

import migrate from "@oxlint/migrate";

const ESLINT_ONLY_PLUGINS = [
  {
    package: "@eslint-community/eslint-plugin-eslint-comments",
    rulePrefix: "@eslint-community/eslint-comments/",
    reason:
      "These rules can throw RangeError in Oxlint when they report directives.",
  },
  {
    package: "@eslint-react/eslint-plugin",
    rulePrefix: "@eslint-react/",
    reason:
      "Oxlint gives JS plugins no type information. Type-aware rules throw.",
  },
  {
    package: "@tanstack/eslint-plugin-start",
    rulePrefix: "@tanstack/start/",
    reason:
      "Oxlint gives JS plugins no type information. Type-aware rules throw.",
  },
  {
    package: "@ninoseki/eslint-plugin-neverthrow",
    rulePrefix: "@ninoseki/neverthrow/",
    reason:
      "Oxlint gives JS plugins no type information. Type-aware rules throw.",
  },
  {
    package: "eslint-plugin-actalog",
    rulePrefix: "actalog/",
    reason: "This plugin is ESLint-only. Its rules use type information.",
  },
];

const ESLINT_ONLY_OPTIONS = [
  {
    rule: "unicorn/filename-case",
    options: ["checkDirectories", "directoryRoots"],
    reason: "Oxlint rejects these directory-check options as unknown fields.",
  },
  {
    rule: "vitest/no-focused-tests",
    options: ["fixable"],
    reason: "The Oxlint rule does not accept configuration options.",
  },
];

const JSON_INDENT = 2;

const removeOptions = (options: unknown[], excluded: string[]) => {
  const excludedKeys = new Set(excluded);
  return options.flatMap((option) => {
    if (option == null || typeof option !== "object" || Array.isArray(option)) {
      return [option];
    }
    const entries = Object.entries(option).filter(
      ([key]) => !excludedKeys.has(key),
    );
    return entries.length === 0 ? [] : [Object.fromEntries(entries)];
  });
};

const configPath = path.join(import.meta.dirname, "..", ".oxlintrc.json");
const hasConfigFile = async () => {
  try {
    await access(configPath);
    return true;
  } catch (error) {
    if (
      error != null &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "ENOENT"
    ) {
      return false;
    }
    throw error;
  }
};

if (await hasConfigFile()) {
  // The ESLint config reads .oxlintrc.json, so load it only after the file check.
  const { default: eslintConfigs } = await import("../eslint.config.ts");
  const config = await migrate(eslintConfigs, undefined, {
    typeAware: true,
    jsPlugins: true,
  });
  const blocks = [config, ...(config.overrides ?? [])];
  for (const block of blocks) {
    if (block.rules != null) {
      block.rules = Object.fromEntries(
        Object.entries(block.rules)
          .filter(([rule]) =>
            ESLINT_ONLY_PLUGINS.every(
              (plugin) => !rule.startsWith(plugin.rulePrefix),
            ),
          )
          .map(([rule, value]) => {
            const exclusion = ESLINT_ONLY_OPTIONS.find(
              (entry) => entry.rule === rule,
            );
            if (exclusion == null || !Array.isArray(value)) {
              return [rule, value];
            }
            const [severity, ...options] = value;
            const remaining = removeOptions(options, exclusion.options);
            return [
              rule,
              remaining.length === 0 ? severity : [severity, ...remaining],
            ];
          }),
      );
    }
    if (block.jsPlugins == null) {
      continue;
    }
    block.jsPlugins = block.jsPlugins.filter((plugin) =>
      ESLINT_ONLY_PLUGINS.every(
        (entry) =>
          entry.package !==
          (typeof plugin === "string" ? plugin : plugin.specifier),
      ),
    );
    if (block.jsPlugins.length === 0) {
      delete block.jsPlugins;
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

  const backupDirectory = path.join(
    import.meta.dirname,
    "..",
    "node_modules/.cache/oxlintrc",
  );
  await mkdir(backupDirectory, { recursive: true });
  const backupPath = path.join(backupDirectory, `previous-${Date.now()}.json`);
  await copyFile(configPath, backupPath);
  process.stdout.write(`Previous config: ${backupPath}\n`);
  await writeFile(configPath, `${JSON.stringify(config, null, JSON_INDENT)}\n`);
} else {
  process.stderr.write(
    "Restore .oxlintrc.json from git, because eslint.config.ts reads it.\n",
  );
  process.exitCode = 1;
}
