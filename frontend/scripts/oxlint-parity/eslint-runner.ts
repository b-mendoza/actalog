import path from "node:path";

import vitestPlugin from "@vitest/eslint-plugin";
import type { ESLint } from "eslint";
import { Linter } from "eslint";
import love from "eslint-config-love";
import importX from "eslint-plugin-import-x";
import jsxA11yX from "eslint-plugin-jsx-a11y-x";
import reactHooks from "eslint-plugin-react-hooks";
import { configs as sonarjsConfigs } from "eslint-plugin-sonarjs";
import unicorn from "eslint-plugin-unicorn";
import tseslint from "typescript-eslint";

import { runTypeAwareEslintGroup } from "./eslint-type-aware.ts";
import type { CapturedCase } from "./types.ts";

const TS_EXTENSIONS = new Set([".ts", ".tsx", ".mts", ".cts"]);
const JSX_EXTENSIONS = new Set([".jsx", ".tsx"]);
const WRITABLE_GLOBAL_VALUES = new Set<unknown>([
  true,
  "writable",
  "writeable",
]);
const READONLY_GLOBAL_VALUES = new Set<unknown>([
  false,
  "readonly",
  "readable",
]);

const FRONTEND_DIRECTORY = path.resolve(import.meta.dirname, "../..");

const asEslintPlugin = (value: unknown): ESLint.Plugin =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Third-party plugins expose compatible ESLint.Plugin objects with differing @types/eslint versions.
  value as ESLint.Plugin;

const getPluginRecord = (): Record<string, ESLint.Plugin> => {
  const lovePlugins = love.plugins ?? {};
  const sonarjsPlugins = sonarjsConfigs.recommended.plugins ?? {};
  const plugins: Record<string, ESLint.Plugin> = {
    "@typescript-eslint": asEslintPlugin(tseslint.plugin),
    "import-x": asEslintPlugin(importX),
    "jsx-a11y-x": asEslintPlugin(jsxA11yX),
    "react-hooks": asEslintPlugin(reactHooks),
    unicorn: asEslintPlugin(unicorn),
    vitest: asEslintPlugin(vitestPlugin),
  };
  if (lovePlugins["promise"] != null) {
    plugins["promise"] = asEslintPlugin(lovePlugins["promise"]);
  }
  if (lovePlugins["n"] != null) {
    plugins["n"] = asEslintPlugin(lovePlugins["n"]);
  }
  if (sonarjsPlugins["sonarjs"] != null) {
    plugins["sonarjs"] = asEslintPlugin(sonarjsPlugins["sonarjs"]);
  }
  return plugins;
};

const INSTALLED_PLUGINS: Readonly<Record<string, ESLint.Plugin>> =
  getPluginRecord();

const SHARED_LINTER = new Linter({ cwd: FRONTEND_DIRECTORY });

const hasRequiresTypeCheckingFlag = (documentation: unknown): boolean =>
  typeof documentation === "object" &&
  documentation != null &&
  "requiresTypeChecking" in documentation &&
  documentation.requiresTypeChecking === true;

export const isTypeAwareEslintRule = (eslintRuleId: string): boolean => {
  if (!eslintRuleId.startsWith("@typescript-eslint/")) {
    return false;
  }
  const ruleName = eslintRuleId.slice("@typescript-eslint/".length);
  const plugin = INSTALLED_PLUGINS["@typescript-eslint"];
  const rule = plugin?.rules?.[ruleName];
  return (
    rule != null &&
    typeof rule !== "function" &&
    hasRequiresTypeCheckingFlag(rule.meta?.docs)
  );
};

export const hasInstalledEslintRule = (eslintRuleId: string): boolean => {
  const slashIndex = eslintRuleId.indexOf("/");
  if (slashIndex === -1) {
    return true;
  }
  const pluginName = eslintRuleId.slice(0, slashIndex);
  const ruleName = eslintRuleId.slice(slashIndex + 1);
  return INSTALLED_PLUGINS[pluginName]?.rules?.[ruleName] != null;
};

const getRulePluginMap = (
  eslintRuleId: string,
): Record<string, ESLint.Plugin> => {
  const slashIndex = eslintRuleId.indexOf("/");
  if (slashIndex === -1) {
    return {};
  }
  const pluginName = eslintRuleId.slice(0, slashIndex);
  const plugin = INSTALLED_PLUGINS[pluginName];
  return plugin == null ? {} : { [pluginName]: plugin };
};

const shouldUseTsParser = (
  eslintRuleId: string,
  filename: string | undefined,
): boolean => {
  if (
    eslintRuleId.startsWith("@typescript-eslint/") ||
    eslintRuleId.startsWith("vitest/") ||
    eslintRuleId.startsWith("import-x/")
  ) {
    return true;
  }
  if (filename == null) {
    return false;
  }
  return TS_EXTENSIONS.has(path.extname(filename).toLowerCase());
};

const shouldEnableJsx = (
  eslintRuleId: string,
  testCase: CapturedCase,
): boolean => {
  if (
    testCase.jsx === true ||
    eslintRuleId.startsWith("jsx-a11y-x/") ||
    eslintRuleId.startsWith("react-hooks/")
  ) {
    return true;
  }
  if (testCase.filename != null) {
    return JSX_EXTENSIONS.has(path.extname(testCase.filename).toLowerCase());
  }
  return false;
};

const normalizeEslintGlobals = (
  globals?: Readonly<Record<string, unknown>>,
): Linter.Globals | undefined => {
  if (globals == null) {
    return undefined;
  }
  const normalized: Linter.Globals = {};
  for (const [name, value] of Object.entries(globals)) {
    if (WRITABLE_GLOBAL_VALUES.has(value)) {
      normalized[name] = "writable";
    } else if (READONLY_GLOBAL_VALUES.has(value)) {
      normalized[name] = "readonly";
    } else if (value === "off") {
      normalized[name] = "off";
    }
  }
  return Object.keys(normalized).length > 0 ? normalized : undefined;
};

export interface EslintCaseInput {
  readonly eslintRuleId: string;
  readonly testCase: CapturedCase;
  readonly typeAware: boolean;
}

export interface EslintCaseResult {
  readonly configError?: string;
  readonly parseError: boolean;
  readonly reported: boolean;
}

const buildRuleEntry = (options: readonly unknown[]): Linter.RuleEntry =>
  options.length > 0 ? ["error", ...options] : "error";

const resolveCaseFilename = (
  filename: string | undefined,
  flags: { readonly isJsx: boolean; readonly isTs: boolean },
): string => {
  if (filename != null) {
    return filename;
  }
  if (flags.isTs) {
    return flags.isJsx ? "case.tsx" : "case.ts";
  }
  return flags.isJsx ? "case.jsx" : "case.js";
};

const buildCaseLanguageOptions = (
  testCase: CapturedCase,
  flags: { readonly isJsx: boolean; readonly isTs: boolean },
): NonNullable<Linter.Config["languageOptions"]> => {
  const globals = normalizeEslintGlobals(testCase.globals);
  return {
    ecmaVersion: testCase.ecmaVersion ?? "latest",
    ...(globals != null && { globals }),
    ...(flags.isTs && { parser: tseslint.parser }),
    parserOptions: {
      ecmaFeatures: {
        ...(testCase.globalReturn != null && {
          globalReturn: testCase.globalReturn,
        }),
        jsx: flags.isJsx,
      },
      ...(testCase.parserEcmaVersion != null && {
        ecmaVersion: testCase.parserEcmaVersion,
      }),
    },
    sourceType: testCase.sourceType ?? "module",
  };
};

const verifyCaseSync = ({
  eslintRuleId,
  testCase,
}: EslintCaseInput): EslintCaseResult => {
  const isTs = shouldUseTsParser(eslintRuleId, testCase.filename);
  const isJsx = shouldEnableJsx(eslintRuleId, testCase);
  const filename = resolveCaseFilename(testCase.filename, { isJsx, isTs });

  const config: Linter.Config = {
    files: ["**", "**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}"],
    languageOptions: buildCaseLanguageOptions(testCase, { isJsx, isTs }),
    linterOptions: {
      reportUnusedDisableDirectives: "off",
    },
    plugins: getRulePluginMap(eslintRuleId),
    rules: {
      [eslintRuleId]: buildRuleEntry(testCase.options),
    },
    ...(testCase.settings != null && { settings: testCase.settings }),
  };

  try {
    const messages = SHARED_LINTER.verify(testCase.code, [config], {
      filename,
    });
    const hasFatal = messages.some((message) => message.fatal === true);
    const hasRuleReport = messages.some(
      (message) => message.ruleId === eslintRuleId,
    );
    return {
      parseError: hasFatal,
      reported: hasRuleReport,
    };
  } catch (error: unknown) {
    return {
      configError: error instanceof Error ? error.message : String(error),
      parseError: false,
      reported: false,
    };
  }
};

export const runEslintOnCase = (input: EslintCaseInput): EslintCaseResult =>
  verifyCaseSync(input);

const classifyVerdict = (
  result: EslintCaseResult,
): "config-error" | "parse-error" | "report" | "clean" => {
  if (result.configError != null) {
    return "config-error";
  }
  if (result.parseError) {
    return "parse-error";
  }
  return result.reported ? "report" : "clean";
};

const formatEditionSkipKey = (
  ecmaVersion: number | undefined,
  parserEcmaVersion: CapturedCase["parserEcmaVersion"],
): string => {
  if (parserEcmaVersion == null) {
    return String(ecmaVersion);
  }
  const languageLabel = ecmaVersion == null ? "latest" : String(ecmaVersion);
  return `${languageLabel} (parser ${String(parserEcmaVersion)})`;
};

const asLatestEditionIfEquivalent = (
  eslintRuleId: string,
  recorded: CapturedCase,
): CapturedCase | null => {
  const scope = { eslintRuleId, typeAware: false };
  const latest: CapturedCase = {
    ...recorded,
    ecmaVersion: undefined,
    parserEcmaVersion: undefined,
  };
  const recordedResult = verifyCaseSync({ ...scope, testCase: recorded });
  const latestResult = verifyCaseSync({ ...scope, testCase: latest });
  return classifyVerdict(recordedResult) === classifyVerdict(latestResult)
    ? latest
    : null;
};

const shouldReconcileEdition = (
  item: CapturedCase,
  shouldSkipEditionCheck: (testCase: CapturedCase) => boolean,
): boolean =>
  (item.ecmaVersion != null || item.parserEcmaVersion != null) &&
  !shouldSkipEditionCheck(item);

export const reconcileCaseEditions = (
  cases: readonly CapturedCase[],
  options: {
    readonly eslintRuleId: string;
    readonly isTypeAware: boolean;
    readonly shouldSkipEditionCheck: (testCase: CapturedCase) => boolean;
  },
): {
  readonly candidates: readonly CapturedCase[];
  readonly editionSkipCounts: ReadonlyMap<string, number>;
  readonly skippedCount: number;
} => {
  const candidates: CapturedCase[] = [];
  const editionSkipCounts = new Map<string, number>();
  let skippedCount = 0;
  for (const item of cases) {
    if (!shouldReconcileEdition(item, options.shouldSkipEditionCheck)) {
      candidates.push(item);
      continue;
    }
    const latest = options.isTypeAware
      ? null
      : asLatestEditionIfEquivalent(options.eslintRuleId, item);
    if (latest == null) {
      const editionKey = formatEditionSkipKey(
        item.ecmaVersion,
        item.parserEcmaVersion,
      );
      editionSkipCounts.set(
        editionKey,
        (editionSkipCounts.get(editionKey) ?? 0) + 1,
      );
      skippedCount += 1;
    } else {
      candidates.push(latest);
    }
  }
  return { candidates, editionSkipCounts, skippedCount };
};

export interface EslintGroupInput {
  readonly cases: readonly CapturedCase[];
  readonly eslintRuleId: string;
  readonly fixtureTsconfigBase?: string;
  readonly options: readonly unknown[];
  readonly typeAware: boolean;
}

export interface EslintGroupResult {
  readonly configErrorHashes: ReadonlySet<string>;
  readonly parseErrorHashes: ReadonlySet<string>;
  readonly reportedHashes: ReadonlySet<string>;
}

const recordSyncCaseResult = (
  caseHash: string,
  result: EslintCaseResult,
  buckets: {
    readonly configErrorHashes: Set<string>;
    readonly parseErrorHashes: Set<string>;
    readonly reportedHashes: Set<string>;
  },
): void => {
  if (result.configError != null) {
    buckets.configErrorHashes.add(caseHash);
  } else if (result.parseError) {
    buckets.parseErrorHashes.add(caseHash);
  } else if (result.reported) {
    buckets.reportedHashes.add(caseHash);
  }
};

export const runEslintOnGroup = async (
  input: EslintGroupInput,
): Promise<EslintGroupResult> => {
  if (input.cases.length === 0) {
    return {
      configErrorHashes: new Set(),
      parseErrorHashes: new Set(),
      reportedHashes: new Set(),
    };
  }
  if (input.typeAware) {
    return runTypeAwareEslintGroup({
      cases: input.cases,
      eslintRuleId: input.eslintRuleId,
      ...(input.fixtureTsconfigBase != null && {
        fixtureTsconfigBase: input.fixtureTsconfigBase,
      }),
      options: input.options,
      plugins: getRulePluginMap(input.eslintRuleId),
    });
  }

  const buckets = {
    configErrorHashes: new Set<string>(),
    parseErrorHashes: new Set<string>(),
    reportedHashes: new Set<string>(),
  };
  for (const testCase of input.cases) {
    const result = verifyCaseSync({
      eslintRuleId: input.eslintRuleId,
      testCase,
      typeAware: false,
    });
    recordSyncCaseResult(testCase.caseHash, result, buckets);
  }
  return buckets;
};
