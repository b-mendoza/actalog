import type { TSESLint } from "@typescript-eslint/utils";
import { ESLintUtils } from "@typescript-eslint/utils";

type RuleDefinition<MessageIds extends string> = Readonly<{
  meta: Pick<TSESLint.RuleMetaData<MessageIds>, "docs" | "messages">;
  create: TSESLint.RuleCreateFunction<MessageIds, []>;
}>;

// All Actalog rules report problems and take no options.
export const defineRule = <MessageIds extends string>({
  meta,
  create,
}: RuleDefinition<MessageIds>): TSESLint.RuleModule<MessageIds> =>
  ESLintUtils.RuleCreator.withoutDocs({
    meta: { type: "problem", ...meta, schema: [] },
    create,
  });
