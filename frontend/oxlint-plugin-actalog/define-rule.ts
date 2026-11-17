import type { TSESLint } from "@typescript-eslint/utils";
import { ESLintUtils } from "@typescript-eslint/utils";

type RuleMeta<MessageIds extends string> = Omit<
  TSESLint.RuleMetaData<MessageIds>,
  "defaultOptions" | "schema" | "type"
> &
  Partial<Pick<TSESLint.RuleMetaData<MessageIds>, "type">>;

type RuleDefinition<MessageIds extends string> = Readonly<{
  meta: RuleMeta<MessageIds>;
  create: (
    context: Readonly<TSESLint.RuleContext<MessageIds, []>>,
  ) => TSESLint.RuleListener;
}>;

// No rule takes options, so the wrapper supplies the empty option schema.
// ESLint does not require meta.type. The typed rule module does, so the
// wrapper supplies "problem" when a rule omits it.
export const defineRule = <MessageIds extends string>({
  meta,
  create,
}: RuleDefinition<MessageIds>): TSESLint.RuleModule<MessageIds> =>
  ESLintUtils.RuleCreator.withoutDocs({
    meta: { type: "problem", ...meta, schema: [] },
    create,
  });
