import type { TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES, ESLintUtils } from "@typescript-eslint/utils";
import type ts from "typescript";

import { defineRule } from "../define-rule.ts";
import { getQueryBindingKind } from "../query-bindings.ts";
import type { RuleContext } from "../type-queries.ts";
import {
  constituentsOf,
  getExportSymbol,
  isInconclusiveType,
} from "../type-queries.ts";

const isQueryClientProvider = (
  node: TSESTree.JSXOpeningElement["name"],
  context: RuleContext,
): boolean => {
  const services = ESLintUtils.getParserServices(context, true);
  if (services.program == null) return false;
  const exported = getExportSymbol(context, services.program, {
    moduleName: "@tanstack/react-query",
    exportName: "QueryClientProvider",
  });
  if (exported == null) return false;
  const type = services.getTypeAtLocation(node);
  return (
    !isInconclusiveType(type) &&
    type === services.program.getTypeChecker().getTypeOfSymbol(exported)
  );
};

const isProviderAttribute = (
  node: TSESTree.JSXAttribute,
  context: RuleContext,
): boolean => {
  if (node.name.type !== AST_NODE_TYPES.JSXIdentifier) return false;
  const kind = getQueryBindingKind(node.parent.name, context.sourceCode);
  return kind === "trpc-provider"
    ? node.name.name === "queryClient" || node.name.name === "trpcClient"
    : node.name.name === "client" &&
        (kind === "query-provider" ||
          isQueryClientProvider(node.parent.name, context));
};

const getAttributeValue = (
  node: TSESTree.JSXAttribute,
):
  | TSESTree.JSXExpressionContainer["expression"]
  | Exclude<TSESTree.JSXAttribute["value"], TSESTree.JSXExpressionContainer> =>
  node.value?.type === AST_NODE_TYPES.JSXExpressionContainer
    ? node.value.expression
    : node.value;

const isQueryClientInstance = (
  node: TSESTree.Node,
  context: RuleContext,
): boolean => {
  const services = ESLintUtils.getParserServices(context, true);
  if (services.program == null) return false;
  const targets = getExportSymbol(context, services.program, {
    moduleName: "@tanstack/react-query",
    exportName: "QueryClient",
  })?.declarations;
  if (targets == null || targets.length === 0) return false;
  const checker = services.program.getTypeChecker();
  const hasClientDeclaration = (
    type: ts.Type,
    visited: Set<ts.Type>,
  ): boolean => {
    if (visited.has(type)) return false;
    visited.add(type);
    if (type.isIntersection()) {
      return type.types.some((part) => hasClientDeclaration(part, visited));
    }
    const symbol = type.getSymbol();
    // A class constructor shares its symbol with the instance type.
    if (symbol == null || type === checker.getTypeOfSymbol(symbol)) {
      return false;
    }
    if (
      symbol.declarations?.some((declaration) =>
        targets.includes(declaration),
      ) === true
    ) {
      return true;
    }
    const bases = checker.getDeclaredTypeOfSymbol(symbol).getBaseTypes() ?? [];
    return bases.some((base) => hasClientDeclaration(base, visited));
  };
  return constituentsOf(services.getTypeAtLocation(node)).some((part) =>
    hasClientDeclaration(part, new Set()),
  );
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
      isQueryClientInstance(value, context))
  );
};

export default defineRule({
  meta: {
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
        if (isProviderAttribute(node, context)) return;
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
