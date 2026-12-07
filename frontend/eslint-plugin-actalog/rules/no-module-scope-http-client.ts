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
  getHttpPropertyName,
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

type FactoryDefault = Readonly<{ index: number; property: string | null }>;

const DEFINED_VALUE_TYPES: ReadonlySet<AST_NODE_TYPES> = new Set([
  AST_NODE_TYPES.Literal,
  AST_NODE_TYPES.ObjectExpression,
  AST_NODE_TYPES.ArrayExpression,
  AST_NODE_TYPES.TemplateLiteral,
  AST_NODE_TYPES.NewExpression,
]);

const isDefinedValue = (node: TSESTree.Node, context: RuleContext): boolean => {
  const value = constValue(node, context.sourceCode);
  return (
    DEFINED_VALUE_TYPES.has(value.type) ||
    ASTUtils.isFunction(value) ||
    getHttpBindingKind(value, context) === "ky"
  );
};

const getLastProperty = (
  object: TSESTree.ObjectExpression,
  name: string,
): TSESTree.Property | null => {
  for (const property of object.properties.toReversed()) {
    if (property.type === AST_NODE_TYPES.SpreadElement) return null;
    const key = getHttpPropertyName(property);
    if (key == null) return null;
    if (key === name) return property;
  }
  return null;
};

const hasDefinedProperty = (
  argument: TSESTree.Node,
  name: string,
  context: RuleContext,
): boolean => {
  const object = unwrapHttpExpression(argument);
  if (object.type !== AST_NODE_TYPES.ObjectExpression) return false;
  const property = getLastProperty(object, name);
  // A literal prototype setter does not define an own property.
  return (
    property?.kind === "init" &&
    (name !== "__proto__" ||
      property.computed ||
      property.shorthand ||
      property.method) &&
    isDefinedValue(property.value, context)
  );
};

const canSkipParameterDefault = (
  callArguments: TSESTree.CallExpression["arguments"],
  { index, property }: FactoryDefault,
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
  return property == null
    ? isDefinedValue(argument, context)
    : hasDefinedProperty(argument, property, context);
};

const getRuntimeParameters = (parameters: readonly TSESTree.Parameter[]) => {
  const [first] = parameters;
  return first?.type === AST_NODE_TYPES.Identifier && first.name === "this"
    ? parameters.slice(1)
    : parameters;
};

const getPropertyDefault = (
  node: TSESTree.CallExpression,
  pattern: TSESTree.Node,
): string | null => {
  if (pattern.type !== AST_NODE_TYPES.ObjectPattern) return null;
  const property = pattern.properties.find(
    (entry) =>
      entry.type === AST_NODE_TYPES.Property &&
      entry.value.type === AST_NODE_TYPES.AssignmentPattern &&
      isWithin(node, entry.value.right),
  );
  return property?.type === AST_NODE_TYPES.Property
    ? getHttpPropertyName(property)
    : null;
};

const getFactoryDefault = (
  node: TSESTree.CallExpression,
  parameters: readonly TSESTree.Parameter[],
): FactoryDefault | null => {
  for (const [index, parameter] of getRuntimeParameters(parameters).entries()) {
    const hasWholeDefault = parameter.type === AST_NODE_TYPES.AssignmentPattern;
    if (hasWholeDefault && isWithin(node, parameter.right)) {
      return { index, property: null };
    }
    const property = getPropertyDefault(
      node,
      hasWholeDefault ? parameter.left : parameter,
    );
    if (property != null) return { index, property };
  }
  return null;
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
    const unconditionalCreators = new Set<TSESTree.Node>();
    const factoryDefaults = new Map<TSESTree.Node, FactoryDefault[]>();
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

        const factoryDefault = getFactoryDefault(node, owner.params);
        if (factoryDefault == null) {
          unconditionalCreators.add(owner);
        } else {
          const defaults = factoryDefaults.get(owner) ?? [];
          defaults.push(factoryDefault);
          factoryDefaults.set(owner, defaults);
        }
      },
      "Program:exit"() {
        for (const node of moduleCalls) {
          const wrapper = getLocalFunction(node.callee, context);
          const doesCallFactoryThroughWrapper =
            wrapper != null &&
            (unconditionalCreators.has(wrapper) ||
              factoryDefaults
                .get(wrapper)
                ?.some(
                  (factoryDefault) =>
                    !canSkipParameterDefault(
                      node.arguments,
                      factoryDefault,
                      context,
                    ),
                ) === true);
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
