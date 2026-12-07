import { createHash } from "node:crypto";
import path from "node:path";

import { ESLint } from "eslint";

import type { CapturedCase, CaptureFailure } from "./types.ts";
import {
  isRecord,
  mergeRecordLayers,
  parseCaseJsonOptions,
  parseJsonRecord,
  parseJsonSettings,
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

const CASE_KINDS = ["valid", "invalid"] as const;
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

const resolveFromLayers = (
  layers: readonly UnknownRecord[],
  read: (layer: UnknownRecord) => unknown,
): unknown => {
  for (let index = layers.length - 1; index >= 0; index -= 1) {
    const layer = layers[index];
    const value = layer == null ? undefined : read(layer);
    if (value != null) {
      return value;
    }
  }
  return undefined;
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
  record: Readonly<UnknownRecord> | undefined,
): record is Readonly<UnknownRecord> =>
  record != null && Object.keys(record).length > 0;

interface CaseMeta {
  readonly filePath: string;
  readonly kind: "valid" | "invalid";
  readonly realSourceRoot?: string;
  readonly ruleName: string;
  readonly sourceRoot?: string;
  readonly testerConfigs: readonly UnknownRecord[];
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
    if (root == null) {
      continue;
    }
    const relative = getRelativeInsideRoot(root, filename);
    if (relative != null) {
      return relative;
    }
  }
  return filename;
};

interface CaseMetadata {
  readonly ecmaVersion?: number;
  readonly filename?: string;
  readonly globalReturn?: boolean;
  readonly globals?: CapturedCase["globals"];
  readonly jsx?: boolean;
  readonly parserEcmaVersion?: CapturedCase["parserEcmaVersion"];
  readonly settings?: CapturedCase["settings"];
  readonly sourceType?: CapturedCase["sourceType"];
}

const resolveFilename = (
  layers: readonly UnknownRecord[],
  isTs: boolean,
  isJsx: boolean,
): string | undefined => {
  const explicit = resolveFromLayers(layers, (layer) =>
    typeof layer["filename"] === "string" ? layer["filename"] : undefined,
  );
  if (typeof explicit === "string") {
    return explicit;
  }
  if (!isTs) {
    return undefined;
  }
  return isJsx ? "case.tsx" : "case.ts";
};

const extractEditionAndSyntaxMetadata = (
  layers: readonly UnknownRecord[],
  parserKind: ParserKind,
): CaseMetadata => {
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
  const jsxRaw = resolveFromLayers(layers, (layer) =>
    readEcmaFeatureFlag(layer, "jsx"),
  );
  const jsx = typeof jsxRaw === "boolean" ? jsxRaw : undefined;
  const sourceType = asSourceType(
    resolveFromLayers(
      layers,
      (layer) =>
        asSourceType(readLanguageOptions(layer)?.["sourceType"]) ??
        asSourceType(
          readRecordProperty(layer, "parserOptions")?.["sourceType"],
        ),
    ),
  );
  const filename = resolveFilename(layers, parserKind === "ts", jsx === true);
  return {
    ...(ecmaVersion != null && { ecmaVersion }),
    ...(filename != null && { filename }),
    ...(jsx != null && { jsx }),
    ...(parserEcmaVersion != null && { parserEcmaVersion }),
    ...(sourceType != null && { sourceType }),
  };
};

const extractContextMetadata = (
  layers: readonly UnknownRecord[],
): CaseMetadata => {
  const globalReturnRaw = resolveFromLayers(layers, (layer) =>
    readEcmaFeatureFlag(layer, "globalReturn"),
  );
  const globalReturn =
    typeof globalReturnRaw === "boolean" ? globalReturnRaw : undefined;
  const globals = parseJsonRecord(
    mergeRecordLayers(
      layers,
      (layer) =>
        readRecordProperty(readLanguageOptions(layer), "globals") ??
        readRecordProperty(layer, "globals"),
    ),
  );
  const settings = parseJsonSettings(layers);
  return {
    ...(globalReturn != null && { globalReturn }),
    ...(globals != null && { globals }),
    ...(settings != null && { settings }),
  };
};

type NormalizedCaseResult =
  | { readonly capturedCase: CapturedCase; readonly status: "captured" }
  | { readonly reason: string; readonly status: "rejected" };

const computeNormalizedCaseHash = (input: {
  readonly code: string;
  readonly meta: CaseMeta;
  readonly metadata: CaseMetadata;
  readonly options: CapturedCase["options"];
}): string => {
  const { code, meta, metadata, options } = input;
  const hashFilename = normalizeFilenameForHash(metadata.filename, meta);
  const payload = {
    ...(hashFilename != null && { filename: hashFilename }),
    ...(metadata.jsx != null && { jsx: metadata.jsx }),
    ...(metadata.sourceType != null && { sourceType: metadata.sourceType }),
    code,
    ...(metadata.globalReturn === true && { globalReturn: true }),
    ...(hasEntries(metadata.globals) && {
      globals: sortKeysDeep(metadata.globals),
    }),
    kind: meta.kind,
    options,
    rule: meta.ruleName,
    ...(hasEntries(metadata.settings) && {
      settings: sortKeysDeep(metadata.settings),
    }),
  };
  return createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex")
    .slice(0, CASE_HASH_HEX_LENGTH);
};

const buildNormalizedCase = (
  caseObject: UnknownRecord,
  meta: CaseMeta,
): NormalizedCaseResult => {
  const normalizedOptions = parseCaseJsonOptions(caseObject);
  if (!normalizedOptions.ok) {
    return { reason: normalizedOptions.reason, status: "rejected" };
  }
  const code = typeof caseObject["code"] === "string" ? caseObject["code"] : "";
  const layers = [...meta.testerConfigs, caseObject];
  const parserKind = extractParserKind(
    resolveFromLayers(
      layers,
      (layer) => readLanguageOptions(layer)?.["parser"] ?? layer["parser"],
    ),
  );
  const metadata: CaseMetadata = {
    ...extractEditionAndSyntaxMetadata(layers, parserKind),
    ...extractContextMetadata(layers),
  };
  const { options } = normalizedOptions;
  return {
    capturedCase: {
      ...metadata,
      caseHash: computeNormalizedCaseHash({ code, meta, metadata, options }),
      code,
      hasCustomParser: parserKind === "custom",
      kind: meta.kind,
      options,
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

const normalizeTesterConfigs = (
  testerConfig: unknown,
): readonly UnknownRecord[] =>
  (Array.isArray(testerConfig) ? testerConfig : [testerConfig]).filter(
    (layer): layer is UnknownRecord => isRecord(layer),
  );

const resolveNonEmptyText = (
  primary: string | undefined,
  fallback: string,
): string => (primary != null && primary.length > 0 ? primary : fallback);

export const recordRuleTesterRun = (
  state: CaptureState,
  testerConfig: unknown,
  runArguments: { readonly ruleName: string; readonly tests: unknown },
): void => {
  if (!isRecord(runArguments.tests)) {
    return;
  }
  const sharedMeta = {
    filePath: resolveNonEmptyText(state.currentFilePath, "<unknown>"),
    ...(state.realSourceRoot != null && {
      realSourceRoot: state.realSourceRoot,
    }),
    ruleName: resolveNonEmptyText(state.currentRuleName, runArguments.ruleName),
    ...(state.sourceRoot != null && { sourceRoot: state.sourceRoot }),
    testerConfigs: normalizeTesterConfigs(testerConfig),
  };
  for (const kind of CASE_KINDS) {
    appendCases(state, runArguments.tests[kind], { ...sharedMeta, kind });
  }
};
