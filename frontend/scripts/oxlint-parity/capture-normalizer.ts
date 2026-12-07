import { createHash } from "node:crypto";
import path from "node:path";

import { ESLint } from "eslint";

import type { CapturedCase, CaptureFailure } from "./types.ts";
import {
  isRecord,
  parseCaseJsonOptions,
  parseJsonRecord,
  readRecordProperty,
} from "./types.ts";

export const COLLECTOR_SYMBOL_KEY = "actalog.oxlint-parity.collector";
export const PARSER_MARKER_KEY = "__oxlintParityParserKind";

const CASE_HASH_HEX_LENGTH = 16;
const FIRST_YEAR_BASED_ECMA_VERSION = 2015;
const FIRST_YEAR_BASED_ECMA_ALIAS = 6;
const ECMA_VERSION_YEAR_OFFSET = 2009;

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
const STRING_COLLATOR = new Intl.Collator("en");

type ParserKind = "standard" | "ts" | "custom";
type UnknownRecord = Record<string, unknown>;

export interface CaptureState {
  readonly cases: CapturedCase[];
  currentFilePath?: string;
  currentRuleName: string;
  readonly failures: CaptureFailure[];
  readonly realSourceRoot?: string;
  readonly sourceRoot?: string;
}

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

const readEcmaFeatureFlag = (
  config: Record<string, unknown>,
  feature: "globalReturn" | "jsx",
): boolean | undefined => {
  const flatOptions = readRecordProperty(
    readRecordProperty(config, "languageOptions"),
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

const readEcmaVersion = (config: Record<string, unknown>): unknown =>
  readRecordProperty(config, "languageOptions")?.["ecmaVersion"] ??
  readRecordProperty(config, "parserOptions")?.["ecmaVersion"];

const readParserEcmaVersion = (config: Record<string, unknown>): unknown =>
  readRecordProperty(
    readRecordProperty(config, "languageOptions"),
    "parserOptions",
  )?.["ecmaVersion"];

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
  readonly globalReturn?: true;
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
  readonly filePath: string;
  readonly kind: "valid" | "invalid";
  readonly realSourceRoot?: string;
  readonly ruleName: string;
  readonly sourceRoot?: string;
  readonly testerConfig: UnknownRecord;
}

const getRelativeInsideRoot = (root: string, target: string): string | null => {
  const relativePath = path.relative(path.resolve(root), path.resolve(target));
  return relativePath === "" ||
    relativePath === ".." ||
    relativePath.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relativePath)
    ? null
    : relativePath.split(path.sep).join("/");
};

const normalizeFilenameForHash = (
  filename: string | undefined,
  meta: Pick<CaseMeta, "realSourceRoot" | "sourceRoot">,
): string | undefined => {
  if (filename == null || !path.isAbsolute(filename)) {
    return filename;
  }
  for (const root of [meta.sourceRoot, meta.realSourceRoot]) {
    const relative =
      root == null ? null : getRelativeInsideRoot(root, filename);
    if (relative != null) {
      return relative;
    }
  }
  return filename;
};

const mergeNamedSection = (
  base: Record<string, unknown> | undefined,
  override: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined =>
  base == null && override == null ? undefined : { ...base, ...override };

const resolveEditions = (
  caseObject: Record<string, unknown>,
  testerConfig: Record<string, unknown>,
) => {
  const ecmaVersion = normalizeEcmaVersion(
    readEcmaVersion(caseObject) ?? readEcmaVersion(testerConfig),
  );
  const parserEcmaVersion = normalizeParserEcmaVersion(
    readParserEcmaVersion(caseObject) ?? readParserEcmaVersion(testerConfig),
    ecmaVersion,
  );
  return {
    ...(ecmaVersion != null && { ecmaVersion }),
    ...(parserEcmaVersion != null && { parserEcmaVersion }),
  };
};

const extractOptionalMetadata = (
  caseObject: Record<string, unknown>,
  testerConfig: Record<string, unknown>,
  parserKind: ParserKind,
) => {
  const editions = resolveEditions(caseObject, testerConfig);
  const jsx =
    readEcmaFeatureFlag(caseObject, "jsx") ??
    readEcmaFeatureFlag(testerConfig, "jsx");
  const sourceType = readSourceType(caseObject) ?? readSourceType(testerConfig);
  const filename = resolveCaseFilename(caseObject, testerConfig, {
    isJsx: jsx === true,
    isTs: parserKind === "ts",
  });
  return {
    ...editions,
    ...(filename != null && { filename }),
    ...(jsx != null && { jsx }),
    ...(sourceType != null && { sourceType }),
  };
};

const extractContextMetadata = (
  caseObject: Record<string, unknown>,
  testerConfig: Record<string, unknown>,
) => {
  const globalReturn =
    readEcmaFeatureFlag(caseObject, "globalReturn") ??
    readEcmaFeatureFlag(testerConfig, "globalReturn");
  const globals = parseJsonRecord(
    mergeNamedSection(readGlobals(testerConfig), readGlobals(caseObject)),
  );
  const settings = parseJsonRecord(
    mergeNamedSection(readSettings(testerConfig), readSettings(caseObject)),
  );
  return {
    ...(globalReturn != null && { globalReturn }),
    ...(globals != null && { globals }),
    ...(settings != null && { settings }),
  };
};

type NormalizedCaseResult =
  | { readonly capturedCase: CapturedCase; readonly status: "captured" }
  | { readonly reason: string; readonly status: "rejected" };

const buildNormalizedCase = (
  caseObject: UnknownRecord,
  meta: CaseMeta,
): NormalizedCaseResult => {
  const normalizedOptions = parseCaseJsonOptions(caseObject);
  if (!normalizedOptions.ok) {
    return { reason: normalizedOptions.reason, status: "rejected" };
  }
  const code = typeof caseObject["code"] === "string" ? caseObject["code"] : "";
  const { options } = normalizedOptions;
  const parserKind = resolveParserKind(caseObject, meta.testerConfig);
  const { ecmaVersion, parserEcmaVersion, ...optionalMetadata } =
    extractOptionalMetadata(caseObject, meta.testerConfig, parserKind);
  const { filename, ...restOptionalMetadata } = optionalMetadata;
  const hashFilename = normalizeFilenameForHash(filename, meta);
  const contextMetadata = extractContextMetadata(caseObject, meta.testerConfig);
  const { globalReturn, globals, settings } = contextMetadata;

  const caseHash = computeCaseHash({
    ...(hashFilename != null && { filename: hashFilename }),
    ...restOptionalMetadata,
    code,
    ...(globalReturn === true && { globalReturn: true }),
    ...(hasEntries(globals) && { globals: sortKeysDeep(globals) }),
    kind: meta.kind,
    options,
    rule: meta.ruleName,
    ...(hasEntries(settings) && { settings: sortKeysDeep(settings) }),
  });

  return {
    capturedCase: {
      ...optionalMetadata,
      ...contextMetadata,
      caseHash,
      code,
      ecmaVersion,
      hasCustomParser: parserKind === "custom",
      kind: meta.kind,
      options,
      parserEcmaVersion,
      rule: meta.ruleName,
    },
    status: "captured",
  };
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
    const raw = typeof item === "string" ? { code: item } : item;
    if (!isRecord(raw) || typeof raw["code"] !== "string") {
      continue;
    }
    const normalized = buildNormalizedCase(raw, meta);
    if (normalized.status === "captured") {
      state.cases.push(normalized.capturedCase);
      continue;
    }
    state.failures.push({
      error: normalized.reason,
      filePath: meta.filePath,
      kind: "unsupported-options",
      ruleName: meta.ruleName,
    });
  }
};

const resolveNonEmptyText = (
  primary: string | undefined,
  fallback: string,
): string => (primary != null && primary.length > 0 ? primary : fallback);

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
  const filePath = resolveNonEmptyText(state.currentFilePath, "<unknown>");
  const normalizedTesterConfig = isRecord(testerConfig) ? testerConfig : {};
  const effectiveRuleName =
    state.currentRuleName.length > 0
      ? state.currentRuleName
      : runArguments.ruleName;

  appendCases(state, runArguments.tests["valid"], {
    filePath,
    kind: "valid",
    ...(state.realSourceRoot != null && {
      realSourceRoot: state.realSourceRoot,
    }),
    ruleName: effectiveRuleName,
    ...(state.sourceRoot != null && { sourceRoot: state.sourceRoot }),
    testerConfig: normalizedTesterConfig,
  });
  appendCases(state, runArguments.tests["invalid"], {
    filePath,
    kind: "invalid",
    ...(state.realSourceRoot != null && {
      realSourceRoot: state.realSourceRoot,
    }),
    ruleName: effectiveRuleName,
    ...(state.sourceRoot != null && { sourceRoot: state.sourceRoot }),
    testerConfig: normalizedTesterConfig,
  });
};
