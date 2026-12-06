import { createHash } from "node:crypto";

import * as z from "zod";

import type { CapturedCase } from "./types.ts";

export const COLLECTOR_SYMBOL_KEY = "actalog.oxlint-parity.collector";
export const PARSER_MARKER_KEY = "__oxlintParityParserKind";

const CASE_HASH_HEX_LENGTH = 16;
const STRING_COLLATOR = new Intl.Collator("en");
const jsonArraySchema = z.array(z.json());
const jsonRecordSchema = z.record(z.string().min(1), z.json());

type ParserKind = "standard" | "ts" | "custom";

export interface CaptureState {
  readonly cases: CapturedCase[];
  currentRuleName: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value != null && !Array.isArray(value);

const asSourceType = (value: unknown): CapturedCase["sourceType"] => {
  if (value === "module") {
    return "module";
  }
  if (value === "script") {
    return "script";
  }
  if (value === "commonjs") {
    return "commonjs";
  }
  return undefined;
};

const extractParserKindFromString = (parser: string): ParserKind => {
  if (parser.includes("typescript-eslint") || parser.includes("ts-parser")) {
    return "ts";
  }
  return parser.includes("espree") ? "standard" : "custom";
};

const extractParserKindFromRecord = (
  parser: Record<string, unknown>,
): ParserKind => {
  const marker = parser[PARSER_MARKER_KEY];
  if (marker === "ts" || marker === "standard") {
    return marker;
  }
  const { meta } = parser;
  if (isRecord(meta) && typeof meta["name"] === "string") {
    if (meta["name"].includes("typescript-eslint")) {
      return "ts";
    }
    if (meta["name"] === "espree") {
      return "standard";
    }
  }
  return "custom";
};

const extractParserKind = (parser: unknown): ParserKind => {
  if (parser == null) {
    return "standard";
  }
  if (typeof parser === "string") {
    return extractParserKindFromString(parser);
  }
  return isRecord(parser) ? extractParserKindFromRecord(parser) : "custom";
};

const getParserOptionsRecord = (
  config: Record<string, unknown>,
): Record<string, unknown> | undefined => {
  const languageOptions = isRecord(config["languageOptions"])
    ? config["languageOptions"]
    : undefined;
  if (languageOptions != null && isRecord(languageOptions["parserOptions"])) {
    return languageOptions["parserOptions"];
  }
  return isRecord(config["parserOptions"])
    ? config["parserOptions"]
    : undefined;
};

const readJsxFlag = (config: Record<string, unknown>): boolean | undefined => {
  const parserOptions = getParserOptionsRecord(config);
  if (parserOptions == null) {
    return undefined;
  }
  const features = isRecord(parserOptions["ecmaFeatures"])
    ? parserOptions["ecmaFeatures"]
    : undefined;
  return typeof features?.["jsx"] === "boolean" ? features["jsx"] : undefined;
};

const readSourceType = (
  config: Record<string, unknown>,
): CapturedCase["sourceType"] => {
  const languageOptions = isRecord(config["languageOptions"])
    ? config["languageOptions"]
    : undefined;
  const fromLanguage = asSourceType(languageOptions?.["sourceType"]);
  if (fromLanguage != null) {
    return fromLanguage;
  }
  const topParserOptions = isRecord(config["parserOptions"])
    ? config["parserOptions"]
    : undefined;
  return asSourceType(topParserOptions?.["sourceType"]);
};

const readGlobals = (
  config: Record<string, unknown>,
): Record<string, unknown> | undefined => {
  const languageOptions = isRecord(config["languageOptions"])
    ? config["languageOptions"]
    : undefined;
  if (languageOptions != null && isRecord(languageOptions["globals"])) {
    return languageOptions["globals"];
  }
  return isRecord(config["globals"]) ? config["globals"] : undefined;
};

const readParser = (config: Record<string, unknown>): unknown => {
  const languageOptions = isRecord(config["languageOptions"])
    ? config["languageOptions"]
    : undefined;
  return languageOptions?.["parser"] ?? config["parser"];
};

const readSettings = (
  config: Record<string, unknown>,
): Record<string, unknown> | undefined =>
  isRecord(config["settings"]) ? config["settings"] : undefined;

const mergeRecords = (input: {
  readonly base?: Record<string, unknown>;
  readonly override?: Record<string, unknown>;
}): Record<string, unknown> | undefined => {
  return input.base == null && input.override == null
    ? undefined
    : { ...input.base, ...input.override };
};

const compareObjectKeys = (left: string, right: string): number => {
  const collated = STRING_COLLATOR.compare(left, right);
  if (collated !== 0) {
    return collated;
  }
  if (left < right) {
    return -1;
  }
  return left > right ? 1 : 0;
};

const sortKeysDeep = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map((item) => sortKeysDeep(item));
  }
  if (isRecord(value)) {
    const sorted: Record<string, unknown> = {};
    const entries = Object.entries(value).toSorted(([left], [right]) =>
      compareObjectKeys(left, right),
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

const hasEntries = (
  record: Readonly<Record<string, unknown>> | undefined,
): record is Readonly<Record<string, unknown>> =>
  record != null && Object.keys(record).length > 0;

const computeCaseHash = (payload: {
  readonly code: string;
  readonly filename?: string;
  readonly globals?: unknown;
  readonly jsx?: boolean;
  readonly kind: "valid" | "invalid";
  readonly options: readonly unknown[];
  readonly rule: string;
  readonly settings?: unknown;
  readonly sourceType?: CapturedCase["sourceType"];
}): string =>
  createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex")
    .slice(0, CASE_HASH_HEX_LENGTH);

const resolveCaseFilename = (
  caseObject: Record<string, unknown>,
  testerConfig: Record<string, unknown>,
  flags: { readonly isJsx: boolean; readonly isTs: boolean },
): string | undefined => {
  if (typeof caseObject["filename"] === "string") {
    return caseObject["filename"];
  }
  if (typeof testerConfig["filename"] === "string") {
    return testerConfig["filename"];
  }
  if (flags.isTs) {
    return flags.isJsx ? "case.tsx" : "case.ts";
  }
  return undefined;
};

const resolveParserKind = (
  caseObject: Record<string, unknown>,
  testerConfig: Record<string, unknown>,
): ParserKind =>
  extractParserKind(readParser(caseObject) ?? readParser(testerConfig));

interface CaseMeta {
  readonly kind: "valid" | "invalid";
  readonly ruleName: string;
  readonly testerConfig: Record<string, unknown>;
}

const mergeNamedSection = (
  base: Record<string, unknown> | undefined,
  override: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined =>
  mergeRecords({
    ...(base != null && { base }),
    ...(override != null && { override }),
  });

const roundTripJson = (value: unknown): unknown => {
  try {
    const serialized = JSON.stringify(value);
    return JSON.parse(serialized);
  } catch {
    return undefined;
  }
};

const toJsonRecord = (
  value: Record<string, unknown> | undefined,
): CapturedCase["globals"] => {
  if (value == null) {
    return undefined;
  }
  const parsed = jsonRecordSchema.safeParse(roundTripJson(value));
  return parsed.success && Object.keys(parsed.data).length > 0
    ? parsed.data
    : undefined;
};

const toJsonOptions = (value: unknown): CapturedCase["options"] => {
  if (!Array.isArray(value)) {
    return [];
  }
  const parsed = jsonArraySchema.safeParse(roundTripJson(value));
  return parsed.success ? parsed.data : [];
};

const extractOptionalMetadata = (
  caseObject: Record<string, unknown>,
  testerConfig: Record<string, unknown>,
  parserKind: ParserKind,
): {
  readonly filename?: string;
  readonly jsx?: boolean;
  readonly sourceType?: CapturedCase["sourceType"];
} => {
  const jsx = readJsxFlag(caseObject) ?? readJsxFlag(testerConfig);
  const sourceType = readSourceType(caseObject) ?? readSourceType(testerConfig);
  const filename = resolveCaseFilename(caseObject, testerConfig, {
    isJsx: jsx === true,
    isTs: parserKind === "ts",
  });
  return {
    ...(filename != null && { filename }),
    ...(jsx != null && { jsx }),
    ...(sourceType != null && { sourceType }),
  };
};

const buildNormalizedCase = (
  caseObject: Record<string, unknown>,
  meta: CaseMeta,
): CapturedCase => {
  const code = typeof caseObject["code"] === "string" ? caseObject["code"] : "";
  const options = toJsonOptions(caseObject["options"]);
  const parserKind = resolveParserKind(caseObject, meta.testerConfig);
  const optionalMetadata = extractOptionalMetadata(
    caseObject,
    meta.testerConfig,
    parserKind,
  );
  const globals = toJsonRecord(
    mergeNamedSection(readGlobals(meta.testerConfig), readGlobals(caseObject)),
  );
  const settings = toJsonRecord(
    mergeNamedSection(
      readSettings(meta.testerConfig),
      readSettings(caseObject),
    ),
  );

  const caseHash = computeCaseHash({
    ...optionalMetadata,
    code,
    ...(hasEntries(globals) && { globals: sortKeysDeep(globals) }),
    kind: meta.kind,
    options,
    rule: meta.ruleName,
    ...(hasEntries(settings) && { settings: sortKeysDeep(settings) }),
  });

  return {
    ...optionalMetadata,
    caseHash,
    code,
    ...(globals != null && { globals }),
    hasCustomParser: parserKind === "custom",
    kind: meta.kind,
    options,
    rule: meta.ruleName,
    ...(settings != null && { settings }),
  };
};

const normalizeSingleCase = (
  rawCase: unknown,
  meta: CaseMeta,
): CapturedCase | null => {
  if (typeof rawCase === "string") {
    return buildNormalizedCase({ code: rawCase }, meta);
  }
  if (isRecord(rawCase) && typeof rawCase["code"] === "string") {
    return buildNormalizedCase(rawCase, meta);
  }
  return null;
};

const appendCases = (
  state: CaptureState,
  items: unknown,
  meta: CaseMeta,
): void => {
  if (!Array.isArray(items)) {
    return;
  }
  for (const item of items) {
    const captured = normalizeSingleCase(item, meta);
    if (captured != null) {
      state.cases.push(captured);
    }
  }
};

export const recordRuleTesterRun = (
  state: CaptureState,
  testerConfig: unknown,
  runArguments: {
    readonly ruleName: string;
    readonly tests: unknown;
  },
): void => {
  if (!isRecord(runArguments.tests)) {
    return;
  }
  const normalizedTesterConfig = isRecord(testerConfig) ? testerConfig : {};
  const effectiveRuleName =
    state.currentRuleName.length > 0
      ? state.currentRuleName
      : runArguments.ruleName;

  appendCases(state, runArguments.tests["valid"], {
    kind: "valid",
    ruleName: effectiveRuleName,
    testerConfig: normalizedTesterConfig,
  });
  appendCases(state, runArguments.tests["invalid"], {
    kind: "invalid",
    ruleName: effectiveRuleName,
    testerConfig: normalizedTesterConfig,
  });
};
