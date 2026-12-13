import { createHash } from "node:crypto";
import path from "node:path";

import { ESLint } from "eslint";

import type {
  CapturedCase,
  CaptureFailure,
  CaptureFileTarget,
} from "./types.ts";
import {
  isRecord,
  mergeRecordLayers,
  parseCaseJsonOptions,
  readRecordProperty,
  sortKeysDeep,
  sourceTypeSchema,
  UNSUPPORTED_OPTIONS_CAPTURE_REASON,
} from "./types.ts";

export const PARSER_MARKER_KEY = "__oxlintParityParserKind";

const CASE_HASH_HEX_LENGTH = 16;
const FIRST_YEAR_BASED_ECMA_VERSION = 2015;
const FIRST_YEAR_BASED_ECMA_ALIAS = 6;
const ECMA_VERSION_YEAR_OFFSET = 2009;
const CASE_KINDS = ["valid", "invalid"] as const;
const STRING_COLLATOR = new Intl.Collator("en");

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
  readonly failures: CaptureFailure[];
  readonly realSourceRoot?: string;
  readonly sourceRoot: string;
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

const hasEntries = (
  record: Readonly<UnknownRecord> | undefined,
): record is Readonly<UnknownRecord> =>
  record != null && Object.keys(record).length > 0;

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
  state: CaptureState,
): string | undefined => {
  if (filename == null || !path.isAbsolute(filename)) {
    return filename;
  }
  for (const root of [state.sourceRoot, state.realSourceRoot]) {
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

const computeNormalizedCaseHash = (
  caseData: Omit<CapturedCase, "caseHash">,
  state: CaptureState,
): string => {
  const hashFilename = normalizeFilenameForHash(caseData.filename, state);
  const payload = {
    ...(hashFilename != null && { filename: hashFilename }),
    ...(caseData.jsx != null && { jsx: caseData.jsx }),
    ...(caseData.sourceType != null && { sourceType: caseData.sourceType }),
    code: caseData.code,
    ...(caseData.globalReturn === true && { globalReturn: true }),
    ...(hasEntries(caseData.globals) && {
      globals: sortKeysDeep(caseData.globals, compareObjectKeys),
    }),
    kind: caseData.kind,
    options: caseData.options,
    rule: caseData.rule,
    ...(hasEntries(caseData.settings) && {
      settings: sortKeysDeep(caseData.settings, compareObjectKeys),
    }),
  };
  return createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex")
    .slice(0, CASE_HASH_HEX_LENGTH);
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

const extractSyntaxFields = (
  layers: readonly UnknownRecord[],
  parserKind: ParserKind,
): Pick<
  CapturedCase,
  "ecmaVersion" | "filename" | "jsx" | "parserEcmaVersion" | "sourceType"
> => {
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

const buildCapturedCase = (input: {
  readonly code: string;
  readonly kind: "valid" | "invalid";
  readonly layers: readonly UnknownRecord[];
  readonly options: CapturedCase["options"];
  readonly ruleName: string;
  readonly state: CaptureState;
}): CapturedCase => {
  const { code, kind, layers, options, ruleName, state } = input;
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
  const caseData: Omit<CapturedCase, "caseHash"> = {
    ...configRecords,
    ...extractSyntaxFields(layers, parserKind),
    code,
    ...(globalReturn != null && { globalReturn }),
    hasCustomParser: parserKind === "custom",
    kind,
    options,
    rule: ruleName,
  };
  return {
    ...caseData,
    caseHash: computeNormalizedCaseHash(caseData, state),
  };
};

const normalizeTesterConfigs = (
  testerConfig: unknown,
): readonly UnknownRecord[] =>
  (Array.isArray(testerConfig) ? testerConfig : [testerConfig]).filter(
    (layer): layer is UnknownRecord => isRecord(layer),
  );

const appendKindCases = (input: {
  readonly items: unknown;
  readonly kind: "valid" | "invalid";
  readonly state: CaptureState;
  readonly target: CaptureFileTarget;
  readonly testerConfigs: readonly UnknownRecord[];
}): void => {
  const { items, kind, state, target, testerConfigs } = input;
  if (!Array.isArray(items)) {
    return;
  }
  for (const item of items) {
    const raw = typeof item === "string" ? { code: item } : item;
    if (!isRecord(raw) || typeof raw["code"] !== "string") {
      continue;
    }
    const options = parseCaseJsonOptions(raw);
    if (options == null) {
      state.failures.push({
        error: UNSUPPORTED_OPTIONS_CAPTURE_REASON,
        filePath: target.filePath,
        kind: "unsupported-options",
        ruleName: target.ruleName,
      });
      continue;
    }
    state.cases.push(
      buildCapturedCase({
        code: raw["code"],
        kind,
        layers: [...testerConfigs, raw],
        options,
        ruleName: target.ruleName,
        state,
      }),
    );
  }
};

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
    appendKindCases({
      items: tests[kind],
      kind,
      state,
      target,
      testerConfigs,
    });
  }
};
