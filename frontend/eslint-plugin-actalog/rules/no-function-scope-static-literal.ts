import type { TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES, TSESLint } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import {
  functionOwner,
  getReferencedVariable,
  isWithin,
} from "../utilities.ts";

type Literal = TSESTree.ObjectExpression | TSESTree.ArrayExpression;
const EMPTY_COUNT = 0;
const ARGUMENTS_NAME = "arguments";
const MAX_SOURCE_LENGTH = 40;
const ELLIPSIS = "...";
const LINE_BREAK = /[\r\n\u{2028}\u{2029}]/v;

const isInParameterDefault = (
  literal: Literal,
  parameter: TSESTree.Parameter,
) => {
  if (!isWithin(literal, parameter)) return false;
  let current: TSESTree.Node = literal;
  while (current !== parameter && current.type !== AST_NODE_TYPES.Program) {
    const parent: TSESTree.Node = current.parent;
    if (
      parent.type === AST_NODE_TYPES.AssignmentPattern &&
      parent.right === current
    ) {
      return true;
    }
    current = parent;
  }
  return false;
};

const isCandidate = (node: Literal) => {
  const items =
    node.type === AST_NODE_TYPES.ObjectExpression
      ? node.properties
      : node.elements;
  if (items.length === EMPTY_COUNT) return false;
  const owner = functionOwner(node);
  if (owner.type === AST_NODE_TYPES.Program) return false;
  return (
    isWithin(node, owner.body) ||
    owner.params.some((parameter) => isInParameterDefault(node, parameter))
  );
};

const isEnclosingBinding = (
  variable: TSESLint.Scope.Variable,
  literal: Literal,
) => {
  if (variable.scope.block.type === AST_NODE_TYPES.Program) return false;
  return variable.defs.some(
    (definition) => !isWithin(definition.name, literal),
  );
};

const isImplicitArguments = (variable: TSESLint.Scope.Variable) =>
  variable.name === ARGUMENTS_NAME &&
  variable.scope.type === TSESLint.Scope.ScopeType.function &&
  variable.defs.length === EMPTY_COUNT;

// The scope manager can leave implicit arguments unresolved in a parameter default.
const isUnresolvedArgumentsRead = (
  node: TSESTree.Identifier | TSESTree.JSXIdentifier,
  sourceCode: TSESLint.SourceCode,
) =>
  node.name === ARGUMENTS_NAME &&
  sourceCode.scopeManager?.globalScope?.through.some(
    (reference) =>
      reference.identifier === node &&
      reference.isValueReference &&
      reference.isRead(),
  ) === true;

// The parser gives `this` in `<this />` and `<this.Item />` as a JSX identifier, not as ThisExpression.
// An attribute name and a member property with that name do not read the receiver.
const isJsxThisRead = (node: TSESTree.JSXIdentifier) => {
  if (node.name !== "this") return false;
  const { parent } = node;
  if (parent.type === AST_NODE_TYPES.JSXMemberExpression) {
    return parent.object === node;
  }
  return (
    parent.type === AST_NODE_TYPES.JSXOpeningElement ||
    parent.type === AST_NODE_TYPES.JSXClosingElement
  );
};

const hasStaticAncestor = (
  node: Literal,
  staticNodes: ReadonlySet<TSESTree.Node>,
) => {
  let current = node.parent;
  while (current.type !== AST_NODE_TYPES.Program) {
    if (staticNodes.has(current)) return true;
    current = current.parent;
  }
  return false;
};

export default defineRule({
  meta: {
    docs: {
      description: "Report fixed object and array literals inside functions.",
    },
    messages: {
      placement:
        "This function defines the literal `{{ source }}`. The literal uses no binding from an enclosing function or block. The function creates a new object or array each time it evaluates the literal. Fixed data is an input to the function. Move fixed data to a named module-scope constant. If the function changes or computes the value, pass it in as an argument or build it without the literal. If the function returns the constant or passes it to other code, give the receiver a copy when the receiver can change it. If the receiver compares objects by identity or uses them as keys, keep only the fixed inputs at module scope. Pass them in as arguments and build a new object where the literal is now.",
    },
  },
  create(context) {
    const open = new Set<Literal>();
    const blocked = new Set<Literal>();
    const staticNodes = new Set<Literal>();
    const enter = (node: Literal) => {
      if (isCandidate(node)) open.add(node);
    };
    const exit = (node: Literal) => {
      if (open.delete(node) && !blocked.delete(node)) staticNodes.add(node);
    };
    // Moving an implicit read such as new.target to module scope can cause a syntax error.
    // Skip the literal rather than resolve which function owns the read.
    const blockOpen = () => {
      for (const node of open) blocked.add(node);
    };
    const checkReference = (
      node: TSESTree.Identifier | TSESTree.JSXIdentifier,
    ) => {
      if (open.size === EMPTY_COUNT) return;
      const variable = getReferencedVariable(node, context.sourceCode);
      if (variable == null) {
        if (isUnresolvedArgumentsRead(node, context.sourceCode)) blockOpen();
        return;
      }
      if (isImplicitArguments(variable)) {
        blockOpen();
        return;
      }
      for (const literal of open) {
        if (isEnclosingBinding(variable, literal)) blocked.add(literal);
      }
    };
    const checkJsxIdentifier = (node: TSESTree.JSXIdentifier) => {
      if (isJsxThisRead(node)) {
        blockOpen();
        return;
      }
      checkReference(node);
    };
    return {
      ObjectExpression: enter,
      ArrayExpression: enter,
      Identifier: checkReference,
      JSXIdentifier: checkJsxIdentifier,
      ThisExpression: blockOpen,
      Super: blockOpen,
      YieldExpression: blockOpen,
      MetaProperty(node) {
        if (node.meta.name === "new" && node.property.name === "target") {
          blockOpen();
        }
      },
      "ObjectExpression:exit": exit,
      "ArrayExpression:exit": exit,
      "Program:exit"() {
        // An enclosing literal can still read a local after its static child ends.
        for (const node of staticNodes) {
          if (hasStaticAncestor(node, staticNodes)) continue;
          const source = context.sourceCode
            .getText(node)
            .replaceAll(/\s+/gv, (whitespace) =>
              LINE_BREAK.test(whitespace) ? " " : whitespace,
            );
          context.report({
            node,
            messageId: "placement",
            data: {
              source:
                source.length > MAX_SOURCE_LENGTH
                  ? source.slice(0, MAX_SOURCE_LENGTH - ELLIPSIS.length) +
                    ELLIPSIS
                  : source,
            },
          });
        }
      },
    };
  },
});
