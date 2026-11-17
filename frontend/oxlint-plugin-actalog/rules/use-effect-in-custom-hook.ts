import type { TSESLint, TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import type { RuleContext } from "../type-queries.ts";
import { isModuleExport } from "../type-queries.ts";
import {
  getConstDeclaratorInitializer,
  getImportName,
  getReferencedVariable,
  getRuntimeImportDeclaration,
  getStaticPropertyName,
  isFunction,
  isTransparentExpression,
  unwrapExpression,
} from "../utilities.ts";

const HOOK_NAME_PATTERN = /^use[A-Z0-9]/v;
const NO_TEMPLATE_EXPRESSIONS = 0;

const getOutermostExpression = (node: TSESTree.Node): TSESTree.Node => {
  let expression = node;
  while (
    expression.parent != null &&
    isTransparentExpression(expression.parent) &&
    expression.parent.expression === expression
  ) {
    expression = expression.parent;
  }
  return expression;
};

const isPatternTarget = (node: TSESTree.Node): boolean => {
  const { parent } = node;
  if (parent?.type === AST_NODE_TYPES.AssignmentPattern) {
    return parent.left === node;
  }
  return parent?.type === AST_NODE_TYPES.Property
    ? parent.value === node &&
        parent.parent.type === AST_NODE_TYPES.ObjectPattern
    : parent != null &&
        ["ArrayPattern", "ObjectPattern", "RestElement"].includes(parent.type);
};

const isWriteOnlyTarget = (node: TSESTree.Node): boolean => {
  const expression = getOutermostExpression(node);
  const { parent } = expression;
  if (parent == null) return false;
  if (isPatternTarget(expression)) return isWriteOnlyTarget(parent);
  return parent.type === AST_NODE_TYPES.AssignmentExpression
    ? parent.operator === "=" && parent.left === expression
    : (parent.type === AST_NODE_TYPES.ForInStatement ||
        parent.type === AST_NODE_TYPES.ForOfStatement) &&
        parent.left === expression;
};

const isReactNamespaceImport = (
  definition: TSESLint.Scope.Definition,
): boolean =>
  getRuntimeImportDeclaration(definition)?.source.value === "react" &&
  (definition.node.type === AST_NODE_TYPES.ImportDefaultSpecifier ||
    definition.node.type === AST_NODE_TYPES.ImportNamespaceSpecifier);

const isReactNamespace = (
  node: TSESTree.Node,
  sourceCode: TSESLint.SourceCode,
  visited: Set<TSESLint.Scope.Variable>,
): boolean => {
  const expression = unwrapExpression(node);
  if (expression.type !== AST_NODE_TYPES.Identifier) return false;
  const binding = getReferencedVariable(expression, sourceCode);
  if (binding == null || visited.has(binding)) return false;
  visited.add(binding);
  return binding.defs.some((definition) => {
    if (isReactNamespaceImport(definition)) return true;
    const initializer = getConstDeclaratorInitializer(definition);
    return (
      initializer != null && isReactNamespace(initializer, sourceCode, visited)
    );
  });
};

const isEffectImport = (
  definition: TSESLint.Scope.Definition,
  context: RuleContext,
): boolean =>
  getImportName(definition, "react") === "useEffect" ||
  (getRuntimeImportDeclaration(definition) != null &&
    isModuleExport(definition.name, context, {
      moduleName: "react",
      exportName: "useEffect",
    }));

const isEffectMember = (
  node: TSESTree.MemberExpression,
  context: RuleContext,
): boolean => {
  const propertyName =
    getStaticPropertyName(node) ?? getStaticKeyValue(node.property);
  return (
    (propertyName === "useEffect" &&
      isReactNamespace(node.object, context.sourceCode, new Set())) ||
    isModuleExport(node, context, {
      moduleName: "react",
      exportName: "useEffect",
    })
  );
};

const isTypeOnlyExport = (node: TSESTree.Node): boolean =>
  (node.type === AST_NODE_TYPES.ExportNamedDeclaration ||
    node.type === AST_NODE_TYPES.ExportSpecifier) &&
  node.exportKind === "type";

const isTypePosition = (node: TSESTree.Node): boolean => {
  let ancestor: TSESTree.Node | undefined = node.parent;
  while (ancestor != null) {
    if (
      ancestor.type === AST_NODE_TYPES.TSTypeQuery ||
      ancestor.type === AST_NODE_TYPES.TSTypeReference ||
      ancestor.type === AST_NODE_TYPES.TSTypeAnnotation ||
      isTypeOnlyExport(ancestor)
    ) {
      return true;
    }
    ancestor = ancestor.parent;
  }
  return false;
};

const hasHookOwner = (node: TSESTree.Node): boolean => {
  let owner: TSESTree.Node | undefined = node.parent;
  while (owner != null && !isFunction(owner)) owner = owner.parent;
  if (owner == null) return false;
  const { parent } = getOutermostExpression(owner);
  return parent?.type === AST_NODE_TYPES.VariableDeclarator &&
    parent.id.type === AST_NODE_TYPES.Identifier
    ? HOOK_NAME_PATTERN.test(parent.id.name)
    : owner.id != null && HOOK_NAME_PATTERN.test(owner.id.name);
};

const getStaticKeyValue = (node: TSESTree.Node): string | null => {
  const key = unwrapExpression(node);
  if (key.type === AST_NODE_TYPES.Literal && typeof key.value === "string") {
    return key.value;
  }
  if (
    key.type !== AST_NODE_TYPES.TemplateLiteral ||
    key.expressions.length > NO_TEMPLATE_EXPRESSIONS
  ) {
    return null;
  }
  const [quasi] = key.quasis;
  return quasi?.value.cooked ?? null;
};

const getDestructuredPropertyName = (
  node: TSESTree.Property,
): string | null => {
  return !node.computed && node.key.type === AST_NODE_TYPES.Identifier
    ? node.key.name
    : getStaticKeyValue(node.key);
};

const getDestructuringSource = (
  node: TSESTree.ObjectPattern,
): TSESTree.Node | null => {
  const { parent } = node;
  if (parent.type === AST_NODE_TYPES.VariableDeclarator) {
    return parent.init;
  }
  return parent.type === AST_NODE_TYPES.AssignmentExpression
    ? parent.right
    : null;
};

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Require React Effects to belong to named custom hooks.",
    },
    messages: {
      effectOutsideCustomHook:
        "React `{{ reference }}` is outside a named custom hook. Effects synchronize with external systems. Calculate derived values during render and handle user actions in event handlers. If external synchronization is necessary, put its setup and cleanup in a purpose-named hook such as `useWindowResize`. Do not hide it in `useMount` or `useUnmount`. Read https://react.dev/learn/you-might-not-need-an-effect.",
      effectExtraction:
        "Do not extract React `{{ reference }}`. Call it directly inside a named custom hook. Extraction hides the call owner. Effects synchronize with external systems. Calculate derived values during render and handle user actions in event handlers. If external synchronization is necessary, put its setup and cleanup in a purpose-named hook such as `useWindowResize`. Do not hide it in `useMount` or `useUnmount`. Read https://react.dev/learn/you-might-not-need-an-effect.",
    },
  },
  create(context) {
    const { sourceCode } = context;
    const checkEffectReference = (node: TSESTree.Node): void => {
      if (isTypePosition(node) || isWriteOnlyTarget(node)) return;
      const expression = getOutermostExpression(node);
      const { parent } = expression;
      const isDirectCall =
        parent?.type === AST_NODE_TYPES.CallExpression &&
        parent.callee === expression;
      if (isDirectCall && hasHookOwner(parent)) return;
      context.report({
        node,
        messageId: isDirectCall
          ? "effectOutsideCustomHook"
          : "effectExtraction",
        data: { reference: sourceCode.getText(node) },
      });
    };

    return {
      Identifier(node) {
        const binding = getReferencedVariable(node, sourceCode);
        if (
          binding == null ||
          binding.references.every(
            (reference) => reference.identifier !== node || !reference.isRead(),
          ) ||
          binding.defs.every(
            (definition) => !isEffectImport(definition, context),
          )
        ) {
          return;
        }
        checkEffectReference(node);
      },
      MemberExpression(node) {
        if (!isEffectMember(node, context)) return;
        checkEffectReference(node);
      },
      ObjectPattern(node) {
        const source = getDestructuringSource(node);
        if (
          source == null ||
          !isReactNamespace(
            source,
            sourceCode,
            new Set<TSESLint.Scope.Variable>(),
          )
        ) {
          return;
        }
        for (const property of node.properties) {
          if (
            property.type !== AST_NODE_TYPES.Property ||
            getDestructuredPropertyName(property) !== "useEffect"
          ) {
            continue;
          }
          const namespace = sourceCode.getText(unwrapExpression(source));
          const member = property.computed
            ? `[${sourceCode.getText(property.key)}]`
            : ".useEffect";
          context.report({
            node: property,
            messageId: "effectExtraction",
            data: { reference: `${namespace}${member}` },
          });
        }
      },
    };
  },
});
