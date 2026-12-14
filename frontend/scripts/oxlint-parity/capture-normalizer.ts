import { ESLint } from "eslint";

import { hashCapturedCase } from "./case-identity.ts";
import type { CapturedCase, CaptureFileTarget } from "./types.ts";
import {
  isRecord,
  mergeRecordLayers,
  parseCaseJsonOptions,
  readRecordProperty,
  sourceTypeSchema,
} from "./types.ts";

export const PARSER_MARKER_KEY = "__oxlintParityParserKind";

const FIRST_YEAR_BASED_ECMA_VERSION = 2015;
const FIRST_YEAR_BASED_ECMA_ALIAS = 6;
const ECMA_VERSION_YEAR_OFFSET = 2009;
const CASE_KINDS = ["valid", "invalid"] as const;

const resolveDefaultEcmaVersion = async (): Promise<number> => {
  const eslint = new ESLint({ overrideConfigFile: true });
  const config = await eslint.calculateConfigForFile("case.js");
  const edition = config?.languageOptions["ecmaVersion"];
  if (typeof edition !== "number") {
    throw new TypeError(
      "Could not resolve the default ECMAScript edition from ESLint",
    );
  }
  return edition;
};

const defaultEcmaVersion = await resolveDefaultEcmaVersion();

type ParserKind = "standard" | "ts" | "custom";
type UnknownRecord = Record<string, unknown>;

export interface CaptureState {
  activeTarget?: CaptureFileTarget;
  readonly cases: CapturedCase[];
  readonly realSourceRoot?: string;
  readonly sourceRoot: string;
}

interface CaptureContext {
  readonly kind: CapturedCase["kind"];
  readonly state: CaptureState;
  readonly target: CaptureFileTarget;
}

const asSourceType = (value: unknown): CapturedCase["sourceType"] => {
  if (typeof value !== "string") {
    return undefined;
  }
  const parsed = sourceTypeSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
};

const extractParserKindFromRecord = (parser: UnknownRecord): ParserKind => {
  const marker = parser[PARSER_MARKER_KEY];
  if (marker === "ts" || marker === "standard") {
    return marker;
  }
  const metaName = readRecordProperty(parser, "meta")?.["name"];
  if (typeof metaName !== "string") {
    return "custom";
  }
  if (metaName.includes("typescript-eslint")) {
    return "ts";
  }
  return metaName === "espree" ? "standard" : "custom";
};

const extractParserKind = (parser: unknown): ParserKind => {
  if (parser == null) {
    return "standard";
  }
  if (typeof parser === "string") {
    if (parser.includes("typescript-eslint") || parser.includes("ts-parser")) {
      return "ts";
    }
    return parser.includes("espree") ? "standard" : "custom";
  }
  return isRecord(parser) ? extractParserKindFromRecord(parser) : "custom";
};

const readLanguageOptions = (layer: UnknownRecord): UnknownRecord | undefined =>
  readRecordProperty(layer, "languageOptions");

const readEcmaFeatureFlag = (
  config: UnknownRecord,
  feature: "globalReturn" | "jsx",
): boolean | undefined => {
  const flatOptions = readRecordProperty(
    readLanguageOptions(config),
    "parserOptions",
  );
  const features =
    readRecordProperty(flatOptions, "ecmaFeatures") ??
    readRecordProperty(
      readRecordProperty(config, "parserOptions"),
      "ecmaFeatures",
    );
  return typeof features?.[feature] === "boolean"
    ? features[feature]
    : undefined;
};

const normalizeEcmaYear = (value: number): number =>
  value >= FIRST_YEAR_BASED_ECMA_ALIAS && value < FIRST_YEAR_BASED_ECMA_VERSION
    ? value + ECMA_VERSION_YEAR_OFFSET
    : value;

const normalizeEcmaVersion = (value: unknown): number | undefined => {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    return undefined;
  }
  const edition = normalizeEcmaYear(value);
  return edition === defaultEcmaVersion ? undefined : edition;
};

const normalizeParserEcmaVersion = (
  value: unknown,
  languageEcmaVersion: number | undefined,
): CapturedCase["parserEcmaVersion"] => {
  let normalized: CapturedCase["parserEcmaVersion"] | null = null;
  if (value === "latest") {
    normalized = languageEcmaVersion == null ? null : "latest";
  } else if (typeof value === "number" && Number.isSafeInteger(value)) {
    const edition = normalizeEcmaYear(value);
    normalized =
      edition === (languageEcmaVersion ?? defaultEcmaVersion) ? null : edition;
  }
  return normalized ?? undefined;
};

function resolveFromLayers<T extends string | boolean>(
  layers: readonly UnknownRecord[],
  read: (layer: UnknownRecord) => T | undefined,
): T | undefined;
function resolveFromLayers(
  layers: readonly UnknownRecord[],
  read: (layer: UnknownRecord) => unknown,
): unknown;
function resolveFromLayers(
  layers: readonly UnknownRecord[],
  read: (layer: UnknownRecord) => unknown,
): unknown {
  for (let index = layers.length - 1; index >= 0; index -= 1) {
    const layer = layers[index];
    const value = layer == null ? undefined : read(layer);
    if (value != null) {
      return value;
    }
  }
  return undefined;
}

const resolveFilename = (
  layers: readonly UnknownRecord[],
  isTs: boolean,
  isJsx: boolean,
): string | undefined => {
  const explicit = resolveFromLayers(layers, (layer) =>
    typeof layer["filename"] === "string" ? layer["filename"] : undefined,
  );
  if (explicit != null) {
    return explicit;
  }
  if (!isTs) {
    return undefined;
  }
  return isJsx ? "case.tsx" : "case.ts";
};

const resolveConfigRecords = (
  layers: readonly UnknownRecord[],
): Pick<CapturedCase, "globals" | "settings"> => {
  const globals = mergeRecordLayers(
    layers,
    (layer) =>
      readRecordProperty(readLanguageOptions(layer), "globals") ??
      readRecordProperty(layer, "globals"),
  );
  const settings = mergeRecordLayers(layers, (layer) =>
    readRecordProperty(layer, "settings"),
  );
  return {
    ...(globals != null && { globals }),
    ...(settings != null && { settings }),
  };
};

const resolveEditions = (
  layers: readonly UnknownRecord[],
): Pick<CapturedCase, "ecmaVersion" | "parserEcmaVersion"> => {
  const ecmaVersion = normalizeEcmaVersion(
    resolveFromLayers(
      layers,
      (layer) =>
        readLanguageOptions(layer)?.["ecmaVersion"] ??
        readRecordProperty(layer, "parserOptions")?.["ecmaVersion"],
    ),
  );
  const parserEcmaVersion = normalizeParserEcmaVersion(
    resolveFromLayers(
      layers,
      (layer) =>
        readRecordProperty(readLanguageOptions(layer), "parserOptions")?.[
          "ecmaVersion"
        ],
    ),
    ecmaVersion,
  );
  return {
    ...(ecmaVersion != null && { ecmaVersion }),
    ...(parserEcmaVersion != null && { parserEcmaVersion }),
  };
};

const buildCapturedCase = (
  raw: UnknownRecord,
  layers: readonly UnknownRecord[],
  context: CaptureContext,
): CapturedCase | undefined => {
  if (typeof raw["code"] !== "string") {
    return undefined;
  }
  const options = parseCaseJsonOptions(raw);
  if (options == null) {
    return undefined;
  }
  const caseCode = raw["code"];
  const parserKind = extractParserKind(
    resolveFromLayers(
      layers,
      (layer) => readLanguageOptions(layer)?.["parser"] ?? layer["parser"],
    ),
  );
  const globalReturn = resolveFromLayers(layers, (layer) =>
    readEcmaFeatureFlag(layer, "globalReturn"),
  );
  const configRecords = resolveConfigRecords(layers);
  const editions = resolveEditions(layers);
  const jsx = resolveFromLayers(layers, (layer) =>
    readEcmaFeatureFlag(layer, "jsx"),
  );
  const sourceType = resolveFromLayers(
    layers,
    (layer) =>
      asSourceType(readLanguageOptions(layer)?.["sourceType"]) ??
      asSourceType(readRecordProperty(layer, "parserOptions")?.["sourceType"]),
  );
  const filename = resolveFilename(layers, parserKind === "ts", jsx === true);
  const caseData: Omit<CapturedCase, "caseHash"> = {
    ...configRecords,
    ...editions,
    code: caseCode,
    ...(filename != null && { filename }),
    ...(globalReturn != null && { globalReturn }),
    hasCustomParser: parserKind === "custom",
    ...(jsx != null && { jsx }),
    kind: context.kind,
    options,
    rule: context.target.ruleName,
    ...(sourceType != null && { sourceType }),
  };
  return {
    ...caseData,
    caseHash: hashCapturedCase(caseData, [
      context.state.sourceRoot,
      context.state.realSourceRoot,
    ]),
  };
};

const normalizeTesterConfigs = (
  testerConfig: unknown,
): readonly UnknownRecord[] =>
  (Array.isArray(testerConfig) ? testerConfig : [testerConfig]).filter(
    (layer): layer is UnknownRecord => isRecord(layer),
  );

// Yield lazily: a case that throws mid-array must not discard the cases before it.
function* iterateCaseRecords(items: unknown): Generator<UnknownRecord> {
  if (!Array.isArray(items)) {
    return;
  }
  for (const item of items) {
    const raw = typeof item === "string" ? { code: item } : item;
    if (isRecord(raw)) {
      yield raw;
    }
  }
}

export const recordRuleTesterRun = (
  state: CaptureState,
  testerConfig: unknown,
  tests: unknown,
): void => {
  const target = state.activeTarget;
  if (target == null || !isRecord(tests)) {
    return;
  }
  const testerConfigs = normalizeTesterConfigs(testerConfig);
  for (const kind of CASE_KINDS) {
    const context: CaptureContext = { kind, state, target };
    const records = iterateCaseRecords(tests[kind]);
    for (const raw of records) {
      const captured = buildCapturedCase(raw, [...testerConfigs, raw], context);
      if (captured != null) {
        state.cases.push(captured);
      }
    }
  }
};
