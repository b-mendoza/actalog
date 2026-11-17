import type { TSESLint, TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import { getQueryBindingKind } from "../query-bindings.ts";
import type { RuleContext } from "../type-queries.ts";
import { matchValueFromModule } from "../type-queries.ts";

const isProviderAttribute = (
  node: TSESTree.JSXAttribute,
  sourceCode: TSESLint.SourceCode,
): boolean => {
  if (node.name.type !== AST_NODE_TYPES.JSXIdentifier) return false;
  const kind = getQueryBindingKind(node.parent.name, sourceCode);
  return kind === "trpc-provider"
    ? node.name.name === "queryClient" || node.name.name === "trpcClient"
    : kind === "query-provider" && node.name.name === "client";
};

const getAttributeValue = (node: TSESTree.JSXAttribute) =>
  node.value?.type === AST_NODE_TYPES.JSXExpressionContainer
    ? node.value.expression
    : node.value;

const QUERY_CLIENT = {
  moduleName: "@tanstack/react-query",
  exportNames: ["QueryClient"],
};

// A missing or empty value has no binding or type to check. The name check
// in the visitor still applies to it.
const isClientValue = (
  value: TSESTree.Node | null,
  context: RuleContext,
): boolean => {
  if (value == null) return false;
  const kind = getQueryBindingKind(value, context.sourceCode);
  return (
    kind === "trpc" ||
    kind === "query-client" ||
    (value.type !== AST_NODE_TYPES.JSXEmptyExpression &&
      matchValueFromModule(value, context, QUERY_CLIENT) === "match")
  );
};

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Read query clients from route context or hooks instead of component props.",
    },
    messages: {
      clientProp:
        "`{{ reference }}` passes a query client through the `{{ attribute }}` prop. In a route file, read `trpc` and `queryClient` with `Route.useRouteContext()`. In a component that lives in its own file, read them with `trpcContext.useTRPC()` and `useQueryClient()` from `@tanstack/react-query`. Remove this prop.",
    },
  },
  create(context) {
    const { sourceCode } = context;
    return {
      JSXAttribute(node) {
        if (isProviderAttribute(node, sourceCode)) return;
        const attribute = sourceCode.getText(node.name);
        const value = getAttributeValue(node);
        if (
          attribute !== "trpc" &&
          attribute !== "queryClient" &&
          !isClientValue(value, context)
        ) {
          return;
        }
        context.report({
          node,
          messageId: "clientProp",
          data: {
            attribute,
            reference: sourceCode.getText(value ?? node.name),
          },
        });
      },
    };
  },
});
