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

const PLUGIN_PREFIX_MAP: Readonly<
  Record<
    string,
    { readonly eslintPrefix: string; readonly plugin: PluginAdapterId }
  >
> = {
  import: { eslintPrefix: "import-x", plugin: "import-x" },
  "jsx-a11y": { eslintPrefix: "jsx-a11y-x", plugin: "jsx-a11y-x" },
  node: { eslintPrefix: "n", plugin: "n" },
  promise: { eslintPrefix: "promise", plugin: "promise" },
  react: { eslintPrefix: "react-hooks", plugin: "react-hooks" },
  typescript: {
    eslintPrefix: "@typescript-eslint",
    plugin: "typescript-eslint",
  },
  unicorn: { eslintPrefix: "unicorn", plugin: "unicorn" },
  vitest: { eslintPrefix: "vitest", plugin: "vitest" },
};

export interface EnabledNativeRule {
  readonly configuredOptions: ReadonlyArray<readonly unknown[]>;
  readonly eslintRuleId: string | null;
  readonly nativeOnly: boolean;
  readonly oxlintRuleId: string;
  readonly plugin: PluginAdapterId | "native-only";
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
  readonly eslintRuleId: string | null;
  readonly nativeOnly: boolean;
  readonly plugin: PluginAdapterId | "native-only";
  readonly shortName: string;
}

const mapOxlintRuleToPlugin = (oxlintRuleId: string): RuleMapping => {
  const slashIndex = oxlintRuleId.indexOf("/");
  if (slashIndex === -1) {
    const isTsExtension = TS_EXTENSION_CORE_RULES.has(oxlintRuleId);
    return {
      eslintRuleId: isTsExtension
        ? `@typescript-eslint/${oxlintRuleId}`
        : oxlintRuleId,
      nativeOnly: false,
      plugin: isTsExtension ? "typescript-eslint" : "eslint",
      shortName: oxlintRuleId,
    };
  }

  const prefix = oxlintRuleId.slice(0, slashIndex);
  const shortName = oxlintRuleId.slice(slashIndex + 1);
  const mapped = PLUGIN_PREFIX_MAP[prefix];
  if (mapped == null) {
    return {
      eslintRuleId: null,
      nativeOnly: true,
      plugin: "native-only",
      shortName,
    };
  }

  const eslintRuleId = `${mapped.eslintPrefix}/${shortName}`;
  if (!hasInstalledEslintRule(eslintRuleId)) {
    return {
      eslintRuleId: null,
      nativeOnly: true,
      plugin: "native-only",
      shortName,
    };
  }

  return {
    eslintRuleId,
    nativeOnly: false,
    plugin: mapped.plugin,
    shortName,
  };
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

export const loadEnabledNativeRules = (
  configPath = OXLINTRC_PATH,
): readonly EnabledNativeRule[] => {
  const raw = readFileSync(configPath, "utf-8");
  const parsed = oxlintrcSchema.parse(JSON.parse(raw));
  const optionSets = collectOptionSets([parsed, ...(parsed.overrides ?? [])]);

  const results: EnabledNativeRule[] = [];
  for (const [oxlintRuleId, optionsMap] of optionSets) {
    const mapped = mapOxlintRuleToPlugin(oxlintRuleId);
    results.push({
      configuredOptions: Array.from(optionsMap, ([, options]) => options),
      eslintRuleId: mapped.eslintRuleId,
      nativeOnly: mapped.nativeOnly,
      oxlintRuleId,
      plugin: mapped.plugin,
      shortName: mapped.shortName,
    });
  }

  return results.toSorted((left, right) =>
    STRING_COLLATOR.compare(left.oxlintRuleId, right.oxlintRuleId),
  );
};
