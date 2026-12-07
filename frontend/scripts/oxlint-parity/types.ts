import * as z from "zod";

export const TYPE_AWARE_PROJECT_INCLUDE: readonly string[] = [
  "case-*/**/*.ts",
  "case-*/**/*.tsx",
  "case-*/**/*.mts",
  "case-*/**/*.cts",
];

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

export const pluginAdapterIdSchema = z.enum(PLUGIN_ADAPTER_IDS);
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

const knownMissSampleSchema = z.object({
  // eslint-disable-next-line zod/prefer-string-schema-with-trim -- Code snippets preserve leading and trailing whitespace.
  code: z.string(),
  description: z.string().trim().min(1),
  eslintRule: z.string().trim().min(1),
  expectedOxlint: z.enum(["miss", "unsupported-option"]),
  filename: z.string().trim().min(1),
  id: z.string().trim().min(1),
  options: z.array(z.json()),
  oxlintRule: z.string().trim().min(1),
});

export const knownMissSamplesSchema = z.array(knownMissSampleSchema);

const acceptedDifferenceEntrySchema = z.object({
  caseHash: z.string().trim().min(1),
  reason: z.string().trim().min(1),
  rule: z.string().trim().min(1),
});
export type AcceptedDifferenceEntry = z.output<
  typeof acceptedDifferenceEntrySchema
>;

export const acceptedDifferencesSchema = z.object({
  entries: z.array(acceptedDifferenceEntrySchema),
  pinnedCounts: z.record(z.string().min(1), z.int().nonnegative()),
});
export type AcceptedDifferences = z.output<typeof acceptedDifferencesSchema>;

const sourceTypeSchema = z.enum(["module", "script", "commonjs"]);
const parserEcmaVersionSchema = z.union([z.int(), z.literal("latest")]);

const capturedCaseSchema = z.object({
  caseHash: z.string().trim().min(1),
  // eslint-disable-next-line zod/prefer-string-schema-with-trim -- Code snippets preserve leading and trailing whitespace.
  code: z.string(),
  ecmaVersion: z.int().optional(),
  // eslint-disable-next-line zod/prefer-string-schema-with-trim -- Upstream test filenames can contain meaningful paths.
  filename: z.string().optional(),
  globalReturn: z.boolean().optional(),
  globals: z.record(z.string().min(1), z.json()).optional(),
  hasCustomParser: z.boolean(),
  jsx: z.boolean().optional(),
  kind: z.enum(["valid", "invalid"]),
  options: z.array(z.json()),
  parserEcmaVersion: parserEcmaVersionSchema.optional(),
  rule: z.string().trim().min(1),
  settings: z.record(z.string().min(1), z.json()).optional(),
  sourceType: sourceTypeSchema.optional(),
});
export type CapturedCase = z.output<typeof capturedCaseSchema>;

const captureFailureSchema = z.object({
  error: z.string().trim().min(1),
  filePath: z.string().trim().min(1),
  ruleName: z.string().trim().min(1),
});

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
  readonly scope: "ecmaVersion" | "globalReturn";
}

export interface RuleParityResult {
  readonly agreeCount: number;
  readonly captureFailures: number;
  readonly eslintRuleId: string | null;
  readonly findings: readonly ParityFinding[];
  readonly matchingOptionComparedCount: number;
  readonly nativeOnly: boolean;
  readonly notComparedReason?: string;
  readonly oxlintRuleId: string;
  readonly plugin: PluginAdapterId | "native-only";
  readonly skippedCount: number;
  readonly unsupportedOptionGroups: readonly UnsupportedOptionGroup[];
  readonly unsupportedScopeSkips?: readonly UnsupportedScopeSkip[];
}

export interface PluginCoverage {
  readonly captured: number;
  readonly compared: number;
  readonly failures: number;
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
  readonly countedFalsePositiveCount: number;
  readonly countedFindings: readonly ParityFinding[];
  readonly countedMissCount: number;
  readonly informationalCount: number;
  readonly pinnedCountDrops: readonly PinnedCountDrop[];
  readonly shouldFail: boolean;
  readonly staleEntries: readonly AcceptedDifferenceEntry[];
  readonly zeroMatchingOptionCoverageRules: readonly string[];
}
