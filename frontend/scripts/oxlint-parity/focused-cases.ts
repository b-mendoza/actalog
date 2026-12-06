import { createHash } from "node:crypto";

import * as z from "zod";

import type { EnabledNativeRule } from "./oxlint-config.ts";
import type { CapturedCase } from "./types.ts";

const ANCHOR_HAS_CONTENT_RULE_ID = "jsx-a11y/anchor-has-content";
const CASE_HASH_HEX_LENGTH = 16;

const anchorComponentsOptionSchema = z.object({
  components: z.array(z.string().trim().min(1)),
});
const jsonOptionsSchema = z.array(z.json());

const computeFocusedCaseHash = (payload: {
  readonly code: string;
  readonly jsx: boolean;
  readonly kind: "valid" | "invalid";
  readonly options: CapturedCase["options"];
  readonly rule: string;
}): string =>
  createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex")
    .slice(0, CASE_HASH_HEX_LENGTH);

const buildAnchorCase = (input: {
  readonly code: string;
  readonly kind: "valid" | "invalid";
  readonly options: CapturedCase["options"];
  readonly ruleId: string;
}): CapturedCase => ({
  caseHash: computeFocusedCaseHash({
    code: input.code,
    jsx: true,
    kind: input.kind,
    options: input.options,
    rule: input.ruleId,
  }),
  code: input.code,
  hasCustomParser: false,
  jsx: true,
  kind: input.kind,
  options: input.options,
  rule: input.ruleId,
});

export const buildFocusedCasesForRule = (
  rule: EnabledNativeRule,
): readonly CapturedCase[] => {
  if (rule.oxlintRuleId !== ANCHOR_HAS_CONTENT_RULE_ID) {
    return [];
  }

  const focusedCases: CapturedCase[] = [];
  for (const configuredOptionTuple of rule.configuredOptions) {
    const parsedFirstOption = anchorComponentsOptionSchema.safeParse(
      configuredOptionTuple[0],
    );
    if (!parsedFirstOption.success) {
      continue;
    }

    const options = jsonOptionsSchema.parse(configuredOptionTuple);
    const uniqueComponents = new Set(parsedFirstOption.data.components);
    for (const component of uniqueComponents) {
      focusedCases.push(
        buildAnchorCase({
          code: `<${component} />`,
          kind: "invalid",
          options,
          ruleId: rule.oxlintRuleId,
        }),
        buildAnchorCase({
          code: `<${component}>Content</${component}>`,
          kind: "valid",
          options,
          ruleId: rule.oxlintRuleId,
        }),
      );
    }
  }

  return focusedCases;
};
