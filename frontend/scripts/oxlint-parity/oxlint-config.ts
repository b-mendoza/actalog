import { readFileSync } from "node:fs";
import path from "node:path";

import * as z from "zod";

import { hasInstalledEslintRule } from "./eslint-runner.ts";
import type { PluginAdapterId } from "./types.ts";

const FRONTEND_DIRECTORY = path.resolve(import.meta.dirname, "../..");
const OXLINTRC_PATH = path.join(FRONTEND_DIRECTORY, ".oxlintrc.json");
const STRING_COLLATOR = new Intl.Collator("en");
const ERROR_SEVERITY_CODE = 2;

const rulesRecordSchema = z.record(z.string().min(1), z.json());
const optionalRulesSchema = rulesRecordSchema.optional();
const overrideEntrySchema = z.object({ rules: optionalRulesSchema });

const oxlintrcSchema = z.object({
  overrides: z.array(overrideEntrySchema).optional(),
  rules: optionalRulesSchema,
});

const ENABLED_SEVERITIES: ReadonlySet<unknown> = new Set([
  "warn",
  "error",
  "deny",
  1,
  ERROR_SEVERITY_CODE,
]);

// Core Oxlint rules whose active ESLint counterpart in policy.ts is @typescript-eslint/*.
const TS_EXTENSION_CORE_RULES: ReadonlySet<string> = new Set([
  "class-methods-use-this",
  "default-param-last",
  "init-declarations",
  "max-params",
  "no-array-constructor",
  "no-dupe-class-members",
  "no-empty-function",
  "no-magic-numbers",
  "no-shadow",
  "no-unused-expressions",
  "no-unused-vars",
  "no-use-before-define",
  "no-useless-constructor",
]);

const PLUGIN_PREFIX_MAP: Readonly<Record<string, PluginAdapterId>> = {
  import: "import-x",
  "jsx-a11y": "jsx-a11y-x",
  node: "n",
  promise: "promise",
  react: "react-hooks",
  typescript: "typescript-eslint",
  unicorn: "unicorn",
  vitest: "vitest",
};

export interface EnabledNativeRule {
  readonly configuredOptions: ReadonlyArray<readonly unknown[]>;
  readonly eslintRuleId: string;
  readonly oxlintRuleId: string;
  readonly plugin: PluginAdapterId;
  readonly shortName: string;
}

const sortKeysDeep = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map((item) => sortKeysDeep(item));
  }
  if (typeof value === "object" && value != null) {
    const sorted: Record<string, unknown> = {};
    const entries = Object.entries(value).toSorted(([left], [right]) =>
      STRING_COLLATOR.compare(left, right),
    );
    for (const [key, item] of entries) {
      if (item !== undefined) {
        sorted[key] = sortKeysDeep(item);
      }
    }
    return sorted;
  }
  return value;
};

export const canonicalizeOptions = (options: readonly unknown[]): string =>
  JSON.stringify(sortKeysDeep(options));

export const doesMatchConfiguredOptions = (
  configuredOptions: ReadonlyArray<readonly unknown[]>,
  caseOptions: readonly unknown[],
): boolean => {
  const target = canonicalizeOptions(caseOptions);
  return configuredOptions.some(
    (candidate) => canonicalizeOptions(candidate) === target,
  );
};

interface RuleMapping {
  readonly eslintRuleId: string;
  readonly plugin: PluginAdapterId;
  readonly shortName: string;
}

const mapOxlintRuleToPlugin = (oxlintRuleId: string): RuleMapping | null => {
  const slashIndex = oxlintRuleId.indexOf("/");
  if (slashIndex === -1) {
    const isTsExtension = TS_EXTENSION_CORE_RULES.has(oxlintRuleId);
    return {
      eslintRuleId: isTsExtension
        ? `@typescript-eslint/${oxlintRuleId}`
        : oxlintRuleId,
      plugin: isTsExtension ? "typescript-eslint" : "eslint",
      shortName: oxlintRuleId,
    };
  }

  const prefix = oxlintRuleId.slice(0, slashIndex);
  const shortName = oxlintRuleId.slice(slashIndex + 1);
  const plugin = PLUGIN_PREFIX_MAP[prefix];
  if (plugin == null) {
    return null;
  }

  const eslintPrefix =
    plugin === "typescript-eslint" ? "@typescript-eslint" : plugin;
  const eslintRuleId = `${eslintPrefix}/${shortName}`;
  return hasInstalledEslintRule(eslintRuleId)
    ? { eslintRuleId, plugin, shortName }
    : null;
};

const extractRuleOptions = (entry: unknown): readonly unknown[] | null => {
  const severity: unknown = Array.isArray(entry) ? entry[0] : entry;
  if (!ENABLED_SEVERITIES.has(severity)) {
    return null;
  }
  return Array.isArray(entry) ? entry.slice(1) : [];
};

const recordRuleEntry = (
  optionSets: Map<string, Map<string, readonly unknown[]>>,
  ruleId: string,
  entry: unknown,
): void => {
  const options = extractRuleOptions(entry);
  if (options == null) {
    return;
  }
  let existing = optionSets.get(ruleId);
  if (existing == null) {
    existing = new Map();
    optionSets.set(ruleId, existing);
  }
  existing.set(canonicalizeOptions(options), options);
};

interface RuleBlock {
  readonly rules?: Record<string, unknown> | undefined;
}

const collectOptionSets = (
  blocks: readonly RuleBlock[],
): Map<string, Map<string, readonly unknown[]>> => {
  const optionSets = new Map<string, Map<string, readonly unknown[]>>();
  for (const block of blocks) {
    const entries = Object.entries(block.rules ?? {});
    for (const [ruleId, entry] of entries) {
      recordRuleEntry(optionSets, ruleId, entry);
    }
  }
  return optionSets;
};

export const parseEnabledNativeRules = (
  rawConfig: unknown,
): readonly EnabledNativeRule[] => {
  const parsed = oxlintrcSchema.parse(rawConfig);
  const optionSets = collectOptionSets([parsed, ...(parsed.overrides ?? [])]);

  const results: EnabledNativeRule[] = [];
  for (const [oxlintRuleId, optionsMap] of optionSets) {
    const mapped = mapOxlintRuleToPlugin(oxlintRuleId);
    if (mapped == null) {
      continue;
    }
    results.push({
      configuredOptions: Array.from(optionsMap, ([, options]) => options),
      eslintRuleId: mapped.eslintRuleId,
      oxlintRuleId,
      plugin: mapped.plugin,
      shortName: mapped.shortName,
    });
  }

  return results.toSorted((left, right) =>
    STRING_COLLATOR.compare(left.oxlintRuleId, right.oxlintRuleId),
  );
};

export const loadEnabledNativeRules = (): readonly EnabledNativeRule[] =>
  parseEnabledNativeRules(JSON.parse(readFileSync(OXLINTRC_PATH, "utf-8")));
