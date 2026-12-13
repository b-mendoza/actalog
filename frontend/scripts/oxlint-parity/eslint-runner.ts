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

import {
  classifyEslintMessages,
  runTypeAwareEslintGroup,
} from "./eslint-type-aware.ts";
import {
  buildErrorRuleEntry,
  normalizeRuleGlobals,
} from "./fixture-workspace.ts";
import { resolveEslintLanguage } from "./replay-scope.ts";
import type {
  CapturedCase,
  EslintCaseVerdict,
  EslintGroupCaseVerdict,
  NonEmptyCapturedCases,
  ObservedPlainJsSourceMode,
  OxlintCaseOutcome,
} from "./types.ts";
import { isUsableVerdict } from "./types.ts";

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

export const getRulePluginMap = (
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

interface EslintCaseInput {
  readonly eslintRuleId: string;
  readonly testCase: CapturedCase;
}

const buildCaseLanguageOptions = (
  testCase: CapturedCase,
  flags: { readonly isJsx: boolean; readonly isTs: boolean },
): NonNullable<Linter.Config["languageOptions"]> => {
  const globals = normalizeRuleGlobals(testCase.globals);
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

const verifyCaseSync = (
  eslintRuleId: string,
  testCase: CapturedCase,
): EslintCaseVerdict => {
  const { filename, isJsx, isTs } = resolveEslintLanguage(
    eslintRuleId,
    testCase,
  );

  const config: Linter.Config = {
    files: ["**", "**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}"],
    languageOptions: buildCaseLanguageOptions(testCase, { isJsx, isTs }),
    linterOptions: {
      reportUnusedDisableDirectives: "off",
    },
    plugins: getRulePluginMap(eslintRuleId),
    rules: {
      [eslintRuleId]: buildErrorRuleEntry(testCase.options),
    },
    ...(testCase.settings != null && { settings: testCase.settings }),
  };

  try {
    const messages = SHARED_LINTER.verify(testCase.code, [config], {
      filename,
    });
    return classifyEslintMessages(messages, eslintRuleId);
  } catch {
    return "config-error";
  }
};

export const runEslintOnCase = ({
  eslintRuleId,
  testCase,
}: EslintCaseInput): EslintCaseVerdict =>
  verifyCaseSync(eslintRuleId, testCase);

export const runPlainReplay = (
  eslintRuleId: string,
  testCase: CapturedCase,
  observedMode: ObservedPlainJsSourceMode | undefined,
): EslintCaseVerdict | undefined => {
  const baseline = runEslintOnCase({ eslintRuleId, testCase });
  if (observedMode == null || !isUsableVerdict(baseline)) {
    return baseline;
  }
  if (observedMode === "missing") {
    return undefined;
  }
  if (observedMode === (testCase.sourceType ?? "module")) {
    return baseline;
  }
  const alternate = runEslintOnCase({
    eslintRuleId,
    testCase: {
      ...testCase,
      sourceType: observedMode,
    },
  });
  return alternate === baseline ? baseline : undefined;
};

export const doesMatchLatestEslintEdition = (
  eslintRuleId: string,
  recorded: CapturedCase,
): boolean =>
  verifyCaseSync(eslintRuleId, recorded) ===
  verifyCaseSync(eslintRuleId, {
    ...recorded,
    ecmaVersion: undefined,
    parserEcmaVersion: undefined,
  });

interface EslintGroupInput {
  readonly cases: NonEmptyCapturedCases;
  readonly eslintRuleId: string;
  readonly oxlintOutcomes: readonly OxlintCaseOutcome[];
  readonly typeAware: boolean;
}

const reconcileCaseSourceMode = (
  baseline: EslintCaseVerdict,
  context: {
    readonly eslintRuleId: string;
    readonly oxlintOutcome: OxlintCaseOutcome;
    readonly testCase: CapturedCase;
  },
): EslintGroupCaseVerdict => {
  const { observedSourceMode, verdict } = context.oxlintOutcome;
  if (observedSourceMode == null || !isUsableVerdict(baseline)) {
    return baseline;
  }
  if (observedSourceMode === "missing") {
    return verdict === "parse-error" ? baseline : "source-type-skip";
  }
  if (observedSourceMode === (context.testCase.sourceType ?? "module")) {
    return baseline;
  }
  const alternate = verifyCaseSync(context.eslintRuleId, {
    ...context.testCase,
    sourceType: observedSourceMode,
  });
  return alternate === baseline ? alternate : "source-type-skip";
};

export const runEslintOnGroup = async (
  input: EslintGroupInput,
): Promise<readonly EslintGroupCaseVerdict[]> => {
  if (input.typeAware) {
    return runTypeAwareEslintGroup({
      cases: input.cases,
      eslintRuleId: input.eslintRuleId,
      plugins: getRulePluginMap(input.eslintRuleId),
    });
  }

  return input.cases.map((testCase, index) => {
    const baseline = verifyCaseSync(input.eslintRuleId, testCase);
    const oxlintOutcome = input.oxlintOutcomes[index];
    return oxlintOutcome == null
      ? baseline
      : reconcileCaseSourceMode(baseline, {
          eslintRuleId: input.eslintRuleId,
          oxlintOutcome,
          testCase,
        });
  });
};
