import * as z from "zod";

import { shouldSkipImportCase } from "./adapters.ts";
import { hashCase } from "./case-identity.ts";
import { runEslintOnCase } from "./eslint-runner.ts";
import type { EnabledNativeRule } from "./oxlint-config.ts";
import { hasMixedCaseKnownExtension } from "./replay-scope.ts";
import type { CapturedCase } from "./types.ts";

const ANCHOR_HAS_CONTENT_RULE_ID = "jsx-a11y/anchor-has-content";

const anchorComponentsOptionSchema = z.object({
  components: z.array(z.string().trim().min(1)),
});

interface FocusedCasePayload {
  readonly code: string;
  readonly jsx: true;
  readonly kind: CapturedCase["kind"];
  readonly options: CapturedCase["options"];
  readonly rule: string;
}

export const deduplicateByPreference = <TItem extends object>(
  items: readonly TItem[],
  getKey: (item: TItem) => string,
  hasCustomParser: (item: TItem) => boolean,
): readonly TItem[] => {
  const deduped = new Map<string, TItem>();
  for (const item of items) {
    const key = getKey(item);
    const existing = deduped.get(key);
    if (
      existing == null ||
      (hasCustomParser(existing) && !hasCustomParser(item))
    ) {
      deduped.set(key, item);
    }
  }
  return Array.from(deduped, ([, value]) => value);
};

const preferStandard = (
  index: Map<string, CapturedCase>,
  key: string,
  item: CapturedCase,
): void => {
  const existing = index.get(key);
  if (existing == null || (existing.hasCustomParser && !item.hasCustomParser)) {
    index.set(key, item);
  }
};

const isExcluded = (rule: EnabledNativeRule, item: CapturedCase): boolean =>
  item.hasCustomParser ||
  (rule.plugin === "import-x" && shouldSkipImportCase(item)) ||
  item.globalReturn === true ||
  hasMixedCaseKnownExtension(item.filename);

const resolveEditionCandidate = (
  rule: EnabledNativeRule,
  item: CapturedCase,
  isTypeAware: boolean,
): CapturedCase | undefined => {
  if (isExcluded(rule, item)) {
    return item;
  }
  if (item.ecmaVersion == null && item.parserEcmaVersion == null) {
    return item;
  }
  if (isTypeAware) {
    return undefined;
  }
  const latest: CapturedCase = {
    ...item,
    ecmaVersion: undefined,
    parserEcmaVersion: undefined,
  };
  return runEslintOnCase({
    eslintRuleId: rule.eslintRuleId,
    testCase: item,
  }) === runEslintOnCase({ eslintRuleId: rule.eslintRuleId, testCase: latest })
    ? latest
    : undefined;
};

const insertFocusedCase = (
  winners: Map<string, CapturedCase>,
  payload: FocusedCasePayload,
): void => {
  const caseHash = hashCase(payload);
  if (!winners.has(caseHash)) {
    winners.set(caseHash, {
      ...payload,
      caseHash,
      hasCustomParser: false,
    });
  }
};

const appendFocusedCases = (
  rule: EnabledNativeRule,
  winners: Map<string, CapturedCase>,
): void => {
  if (rule.oxlintRuleId !== ANCHOR_HAS_CONTENT_RULE_ID) {
    return;
  }

  for (const options of rule.configuredOptions.values()) {
    const parsedFirstOption = anchorComponentsOptionSchema.safeParse(
      options[0],
    );
    if (!parsedFirstOption.success) {
      continue;
    }

    const uniqueComponents = new Set(parsedFirstOption.data.components);
    for (const component of uniqueComponents) {
      insertFocusedCase(winners, {
        code: `<${component} />`,
        jsx: true,
        kind: "invalid",
        options,
        rule: rule.oxlintRuleId,
      });
      insertFocusedCase(winners, {
        code: `<${component}>Content</${component}>`,
        jsx: true,
        kind: "valid",
        options,
        rule: rule.oxlintRuleId,
      });
    }
  }
};

export const selectReplayCases = (
  rule: EnabledNativeRule,
  rawCases: readonly CapturedCase[],
  isTypeAware: boolean,
): readonly CapturedCase[] => {
  // Keep distinct editions until each verdict is known. Findings keep the stable approval hash.
  const byEdition = new Map<string, CapturedCase>();
  for (const item of rawCases) {
    preferStandard(
      byEdition,
      `${item.caseHash}:${String(item.ecmaVersion)}:${String(item.parserEcmaVersion)}`,
      item,
    );
  }

  const winners = new Map<string, CapturedCase>();
  for (const item of byEdition.values()) {
    const candidate = resolveEditionCandidate(rule, item, isTypeAware);
    if (candidate != null) {
      preferStandard(winners, candidate.caseHash, candidate);
    }
  }

  for (const [caseHash, winner] of winners) {
    if (isExcluded(rule, winner)) {
      winners.delete(caseHash);
    }
  }

  appendFocusedCases(rule, winners);
  return Array.from(winners, ([, value]) => value);
};
