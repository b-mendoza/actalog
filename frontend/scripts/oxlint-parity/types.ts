import { types } from "node:util";

import * as z from "zod";

const PLUGIN_ADAPTER_IDS = [
  "eslint",
  "promise",
  "n",
  "vitest",
  "jsx-a11y-x",
  "unicorn",
  "typescript-eslint",
  "import-x",
  "react-hooks",
] as const;

const pluginAdapterIdSchema = z.enum(PLUGIN_ADAPTER_IDS);
export type PluginAdapterId = z.output<typeof pluginAdapterIdSchema>;

const sourceEntrySchema = z.object({
  id: pluginAdapterIdSchema,
  ref: z.string().trim().min(1),
  repo: z.string().trim().min(1),
  sha256: z
    .string()
    .trim()
    .regex(/^[0-9a-f]{64}$/v),
});
export type SourceEntry = z.output<typeof sourceEntrySchema>;

export const sourcesConfigSchema = z.array(sourceEntrySchema);

const acceptedDifferenceGroupSchema = z.object({
  caseHashes: z.tuple([z.string().trim().min(1)], z.string().trim().min(1)),
  reason: z.string().trim().min(1),
  rule: z.string().trim().min(1),
});
export interface AcceptedDifferenceEntry {
  readonly caseHash: string;
  readonly reason: string;
  readonly rule: string;
}

export const acceptedDifferencesSchema = z.object({
  entries: z.array(acceptedDifferenceGroupSchema),
  pinnedCounts: z.record(z.string().min(1), z.int().nonnegative()),
});
export type AcceptedDifferences = z.output<typeof acceptedDifferencesSchema>;

const sourceTypeSchema = z.enum(["module", "script", "commonjs"]);
const parserEcmaVersionSchema = z.union([z.int(), z.literal("latest")]);
const jsonArraySchema = z.array(z.json());
const jsonRecordSchema = z.record(z.string().min(1), z.json());

const capturedCaseSchema = z.object({
  caseHash: z.string().trim().min(1),
  // eslint-disable-next-line zod/prefer-string-schema-with-trim -- Code snippets preserve leading and trailing whitespace.
  code: z.string(),
  ecmaVersion: z.int().optional(),
  // eslint-disable-next-line zod/prefer-string-schema-with-trim -- Upstream test filenames can contain meaningful paths.
  filename: z.string().optional(),
  globalReturn: z.boolean().optional(),
  globals: jsonRecordSchema.optional(),
  hasCustomParser: z.boolean(),
  jsx: z.boolean().optional(),
  kind: z.enum(["valid", "invalid"]),
  options: jsonArraySchema,
  parserEcmaVersion: parserEcmaVersionSchema.optional(),
  rule: z.string().trim().min(1),
  settings: jsonRecordSchema.optional(),
  sourceType: sourceTypeSchema.optional(),
});
export type CapturedCase = z.output<typeof capturedCaseSchema>;
export type NonEmptyCapturedCases = readonly [CapturedCase, ...CapturedCase[]];
export type PlainJsSourceType = z.output<typeof sourceTypeSchema>;
export type EslintCaseVerdict =
  | "clean"
  | "report"
  | "parse-error"
  | "config-error";
export type EslintGroupCaseVerdict = EslintCaseVerdict | "source-type-skip";
export type OxlintCaseVerdict = "clean" | "report" | "parse-error";
export type ObservedPlainJsSourceMode = PlainJsSourceType | "missing";

export interface OxlintCaseOutcome {
  readonly observedSourceMode?: ObservedPlainJsSourceMode;
  readonly verdict: OxlintCaseVerdict;
}

export const isUsableVerdict = (
  verdict: EslintGroupCaseVerdict | OxlintCaseVerdict | undefined,
): verdict is "clean" | "report" => verdict === "clean" || verdict === "report";

const roundTripJson = (value: unknown): unknown => {
  try {
    const serialized = JSON.stringify(value);
    return JSON.parse(serialized);
  } catch {
    return undefined;
  }
};

export const parseJsonRecord = (
  value: Readonly<Record<string, unknown>> | undefined,
): CapturedCase["globals"] => {
  if (value == null) {
    return undefined;
  }
  const parsed = jsonRecordSchema.safeParse(roundTripJson(value));
  return parsed.success && Object.keys(parsed.data).length > 0
    ? parsed.data
    : undefined;
};

type UnknownRecord = Record<string, unknown>;

export const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === "object" && value != null && !Array.isArray(value);

export const readRecordProperty = (
  record: UnknownRecord | undefined,
  key: string,
): UnknownRecord | undefined => {
  const value = record?.[key];
  return isRecord(value) ? value : undefined;
};

const hasMergeableRecordKey = (record: UnknownRecord, key: string): boolean =>
  key !== "__proto__" &&
  Object.getOwnPropertyDescriptor(record, key)?.enumerable === true;

// ESLint merges overlapping non-array objects, replaces arrays, and keeps earlier values on undefined.
const mergeConfigRecords = (
  first: UnknownRecord,
  second: UnknownRecord,
  seen: WeakMap<UnknownRecord, WeakMap<UnknownRecord, UnknownRecord>>,
): UnknownRecord => {
  const seenWithFirst =
    seen.get(first) ?? new WeakMap<UnknownRecord, UnknownRecord>();
  const previous = seenWithFirst.get(second);
  if (previous != null) {
    return previous;
  }

  const merged = { ...first, ...second };
  Reflect.deleteProperty(merged, "__proto__");
  seenWithFirst.set(second, merged);
  seen.set(first, seenWithFirst);
  const keys = Object.keys(second);
  for (const key of keys) {
    if (!hasMergeableRecordKey(first, key)) {
      continue;
    }
    const before = first[key];
    const after = second[key];
    if (isRecord(before) && isRecord(after)) {
      merged[key] = mergeConfigRecords(before, after, seen);
    } else if (after === undefined) {
      merged[key] = before;
    }
  }
  return merged;
};

export const mergeRecordLayers = (
  layers: readonly UnknownRecord[],
  read: (layer: UnknownRecord) => UnknownRecord | undefined,
): UnknownRecord | undefined => {
  let merged: UnknownRecord | null = null;
  for (const layer of layers) {
    const record = read(layer);
    if (record == null) {
      continue;
    }
    merged = mergeConfigRecords(merged ?? {}, record, new WeakMap());
  }
  return merged ?? undefined;
};

export const parseJsonSettings = (
  layers: readonly UnknownRecord[],
): CapturedCase["settings"] =>
  parseJsonRecord(
    mergeRecordLayers(layers, (layer) => readRecordProperty(layer, "settings")),
  );

export const sortKeysDeep = (
  value: unknown,
  compareKeys: (left: string, right: string) => number,
): unknown => {
  if (Array.isArray(value)) {
    return value.map((item) => sortKeysDeep(item, compareKeys));
  }
  if (isRecord(value)) {
    const sorted: Record<string, unknown> = {};
    const entries = Object.entries(value).toSorted(([left], [right]) =>
      compareKeys(left, right),
    );
    for (const [key, item] of entries) {
      if (item !== undefined) {
        sorted[key] = sortKeysDeep(item, compareKeys);
      }
    }
    return sorted;
  }
  return value;
};

export const UNSUPPORTED_OPTIONS_CAPTURE_REASON =
  "RuleTester case options cannot be represented losslessly in JSON";

const isPlainJsonObject = (
  value: unknown,
): value is Readonly<Record<string, unknown>> => {
  if (!isRecord(value)) {
    return false;
  }
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype == null;
};

const isPlainDataProperty = (
  target: object,
  key: string,
  ancestors: Set<object>,
): boolean => {
  const descriptor = Object.getOwnPropertyDescriptor(target, key);
  return (
    descriptor?.enumerable === true &&
    "value" in descriptor &&
    isPlainJsonValue(descriptor.value, ancestors)
  );
};

const isPlainJsonArray = (
  value: readonly unknown[],
  ancestors: Set<object>,
): boolean => {
  if (
    Object.getPrototypeOf(value) !== Array.prototype ||
    "toJSON" in value ||
    ancestors.has(value) ||
    Reflect.ownKeys(value).length !== value.length + 1
  ) {
    return false;
  }
  ancestors.add(value);
  try {
    for (let index = 0; index < value.length; index += 1) {
      if (!isPlainDataProperty(value, String(index), ancestors)) {
        return false;
      }
    }
    return true;
  } finally {
    ancestors.delete(value);
  }
};

const isPlainJsonRecord = (
  value: Readonly<Record<string, unknown>>,
  ancestors: Set<object>,
): boolean => {
  if ("toJSON" in value || ancestors.has(value)) {
    return false;
  }
  ancestors.add(value);
  try {
    for (const key of Reflect.ownKeys(value)) {
      if (
        typeof key !== "string" ||
        key === "toJSON" ||
        key === "__proto__" ||
        !isPlainDataProperty(value, key, ancestors)
      ) {
        return false;
      }
    }
    return true;
  } finally {
    ancestors.delete(value);
  }
};

const isPlainJsonPrimitive = (value: unknown): boolean =>
  (value !== undefined && value == null) ||
  typeof value === "boolean" ||
  typeof value === "string" ||
  (typeof value === "number" &&
    Number.isFinite(value) &&
    !Object.is(value, -0));

const isPlainJsonValue = (value: unknown, ancestors: Set<object>): boolean => {
  if (types.isProxy(value)) {
    return false;
  }
  if (isPlainJsonPrimitive(value)) {
    return true;
  }
  if (Array.isArray(value)) {
    return isPlainJsonArray(value, ancestors);
  }
  return isPlainJsonObject(value) && isPlainJsonRecord(value, ancestors);
};

export type NormalizedOptionsResult =
  | { readonly ok: true; readonly options: CapturedCase["options"] }
  | { readonly ok: false; readonly reason: string };

const unsupportedOptions = {
  ok: false,
  reason: UNSUPPORTED_OPTIONS_CAPTURE_REASON,
} as const;

export const parseCaseJsonOptions = (
  caseObject: Readonly<Record<string, unknown>>,
): NormalizedOptionsResult => {
  try {
    const descriptor = Object.getOwnPropertyDescriptor(caseObject, "options");
    if (descriptor == null) {
      return { ok: true, options: [] };
    }
    if (!Object.hasOwn(descriptor, "value")) {
      return unsupportedOptions;
    }
    const value: unknown = descriptor.value;
    if (
      types.isProxy(value) ||
      !Array.isArray(value) ||
      !isPlainJsonArray(value, new Set())
    ) {
      return unsupportedOptions;
    }
    const parsed = jsonArraySchema.safeParse(roundTripJson(value));
    return parsed.success
      ? { ok: true, options: parsed.data }
      : unsupportedOptions;
  } catch {
    return unsupportedOptions;
  }
};

const captureFileTargetSchema = z.object({
  filePath: z.string().trim().min(1),
  ruleName: z.string().trim().min(1),
});
export type CaptureFileTarget = z.output<typeof captureFileTargetSchema>;

export const captureRequestSchema = z.object({
  adapter: z.string().trim().min(1),
  files: z.array(captureFileTargetSchema).readonly(),
  fixturesRootDir: z.string().trim().optional(),
  sourceRoot: z.string().trim().min(1),
});
export type CaptureRequest = z.output<typeof captureRequestSchema>;

const captureFailureKindSchema = z.enum(["load-error", "unsupported-options"]);

const captureFailureSchema = z.object({
  error: z.string().trim().min(1),
  filePath: z.string().trim().min(1),
  kind: captureFailureKindSchema.optional(),
  ruleName: z.string().trim().min(1),
});
export type CaptureFailure = z.output<typeof captureFailureSchema>;

export const captureBatchResultSchema = z.object({
  cases: z.array(capturedCaseSchema),
  failures: z.array(captureFailureSchema),
});
export type CaptureBatchResult = z.output<typeof captureBatchResultSchema>;

export interface ParityFinding {
  readonly caseHash: string;
  readonly code: string;
  readonly filename?: string;
  readonly kind: "miss" | "false-positive";
  readonly matchesConfigOptions: boolean;
  readonly options: readonly unknown[];
  readonly rule: string;
}

export interface UnsupportedOptionGroup {
  readonly caseCount: number;
  readonly errorMessage: string;
  readonly matchesConfigOptions: boolean;
  readonly options: readonly unknown[];
  readonly rule: string;
}

export interface UnsupportedScopeSkip {
  readonly caseCount: number;
  readonly reason: string;
  readonly rule: string;
  readonly scope:
    | "ecmaVersion"
    | "filename"
    | "globalReturn"
    | "sourceType"
    | "unsupportedOptions";
}

export interface RuleParityResult {
  readonly comparedCount: number;
  readonly eslintRuleId: string;
  readonly findings: readonly ParityFinding[];
  readonly matchingOptionComparedCount: number;
  readonly oxlintRuleId: string;
  readonly plugin: PluginAdapterId;
  readonly skippedCount: number;
  readonly unsupportedOptionGroups: readonly UnsupportedOptionGroup[];
  readonly unsupportedScopeSkips: readonly UnsupportedScopeSkip[];
}

export interface PluginCoverage {
  readonly captured: number;
  readonly compared: number;
  readonly plugin: PluginAdapterId;
  readonly skipped: number;
}

export interface PinnedCountDrop {
  readonly actual: number;
  readonly expected: number;
  readonly plugin: string;
}

export interface ParityEvaluation {
  readonly acceptedCount: number;
  readonly countedFindings: readonly ParityFinding[];
  readonly pinnedCountDrops: readonly PinnedCountDrop[];
  readonly shouldFail: boolean;
  readonly staleEntries: readonly AcceptedDifferenceEntry[];
  readonly zeroMatchingOptionCoverageRules: readonly string[];
}
