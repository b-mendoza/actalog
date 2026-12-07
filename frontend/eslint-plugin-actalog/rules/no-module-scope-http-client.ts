import type { TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES, ASTUtils } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import { compactSource, getHttpBindingKind } from "../http-bindings.ts";
import type { RuleContext } from "../type-queries.ts";
import {
  doesReferToModuleExport,
  getMemberName,
  matchTypeMemberFromModule,
} from "../type-queries.ts";
import {
  constValue,
  functionOwner,
  getReferencedVariable,
  isTestFile,
  isWithin,
  unwrapHttpExpression,
} from "../utilities.ts";

const KY_INSTANCE = { moduleName: "ky", exportNames: ["KyInstance"] };
const HTTP_CLIENT_FACTORY = {
  moduleName: "#/shared/libs/ky/http-client.mod.server",
  exportName: "createHttpClient",
};

const isClientFactory = (
  expression: TSESTree.Node,
  context: RuleContext,
): boolean => {
  const callee = unwrapHttpExpression(expression);
  if (
    getHttpBindingKind(callee, context) === "factory" ||
    doesReferToModuleExport(callee, context, HTTP_CLIENT_FACTORY)
  ) {
    return true;
  }
  if (callee.type !== AST_NODE_TYPES.MemberExpression) return false;
  const memberName = getMemberName(callee, context);
  return (
    (memberName === "create" || memberName === "extend") &&
    matchTypeMemberFromModule(callee.object, context, {
      ...KY_INSTANCE,
      memberName,
    }) === "match"
  );
};

const getLocalFunction = (expression: TSESTree.Node, context: RuleContext) => {
  const { sourceCode } = context;
  const callee = constValue(expression, sourceCode);
  if (ASTUtils.isFunction(callee)) return callee;
  if (callee.type !== AST_NODE_TYPES.Identifier) return null;
  const variable = getReferencedVariable(callee, sourceCode);
  return (
    variable?.defs.find(
      ({ node }) => node.type === AST_NODE_TYPES.FunctionDeclaration,
    )?.node ?? null
  );
};

const DEFINED_ARGUMENT_TYPES: ReadonlySet<AST_NODE_TYPES> = new Set([
  AST_NODE_TYPES.Literal,
  AST_NODE_TYPES.ObjectExpression,
  AST_NODE_TYPES.ArrayExpression,
  AST_NODE_TYPES.TemplateLiteral,
  AST_NODE_TYPES.NewExpression,
]);

const canSkipParameterDefault = (
  callArguments: TSESTree.CallExpression["arguments"],
  index: number,
  context: RuleContext,
): boolean => {
  const argument = callArguments[index];
  if (
    argument == null ||
    callArguments
      .slice(0, index + 1)
      .some((candidate) => candidate.type === AST_NODE_TYPES.SpreadElement)
  ) {
    return false;
  }
  const value = constValue(argument, context.sourceCode);
  return (
    DEFINED_ARGUMENT_TYPES.has(value.type) ||
    ASTUtils.isFunction(value) ||
    getHttpBindingKind(value, context) === "ky"
  );
};

const getRuntimeParameters = (parameters: readonly TSESTree.Parameter[]) => {
  const [first] = parameters;
  return first?.type === AST_NODE_TYPES.Identifier && first.name === "this"
    ? parameters.slice(1)
    : parameters;
};

export default defineRule({
  meta: {
    docs: { description: "Keep HTTP client creation inside request scope." },
    messages: {
      moduleClient:
        "`{{ source }}` creates an HTTP client at module scope. Create clients in `appBindingsMiddleware` for each request and read them with `getAppBindings()`.",
    },
  },
  create(context) {
    if (isTestFile(context.filename)) return {};
    const moduleCalls: TSESTree.CallExpression[] = [];
    const creatorsOutsideTopLevelDefaults = new Set<TSESTree.Node>();
    const factoryDefaultIndices = new Map<TSESTree.Node, Set<number>>();
    return {
      CallExpression(node) {
        const owner = functionOwner(node);
        if (owner.type === AST_NODE_TYPES.Program) {
          moduleCalls.push(node);
          return;
        }
        // Creating a generator iterator runs parameter initializers, not the body.
        if (owner.generator && isWithin(node, owner.body)) return;
        if (!isClientFactory(node.callee, context)) return;

        const index = getRuntimeParameters(owner.params).findIndex(
          (parameter) =>
            parameter.type === AST_NODE_TYPES.AssignmentPattern &&
            isWithin(node, parameter.right),
        );
        if (index === -1) {
          creatorsOutsideTopLevelDefaults.add(owner);
        } else {
          const indices = factoryDefaultIndices.get(owner) ?? new Set<number>();
          indices.add(index);
          factoryDefaultIndices.set(owner, indices);
        }
      },
      "Program:exit"() {
        for (const node of moduleCalls) {
          const wrapper = getLocalFunction(node.callee, context);
          const doesCallFactoryThroughWrapper =
            wrapper != null &&
            (creatorsOutsideTopLevelDefaults.has(wrapper) ||
              [...(factoryDefaultIndices.get(wrapper) ?? [])].some(
                (index) =>
                  !canSkipParameterDefault(node.arguments, index, context),
              ));
          if (
            !doesCallFactoryThroughWrapper &&
            !isClientFactory(node.callee, context)
          ) {
            continue;
          }
          context.report({
            node,
            messageId: "moduleClient",
            data: { source: compactSource(node.callee, context.sourceCode) },
          });
        }
      },
    };
  },
});
