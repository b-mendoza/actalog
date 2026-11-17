import path from "node:path";

import type { TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES, TSESLint } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import {
  constValue,
  getHttpPropertyName,
  getReferencedVariable,
  getStaticPropertyName,
  importedName,
  isFunction,
} from "../utilities.ts";

const FILESYSTEM_MODULES = ["node:fs", "node:fs/promises", "fs", "fs/promises"];
const PATH_SEPARATOR = /[\/\\]/v;

const literalPath = (node: TSESTree.Node): string | null => {
  if (node.type === AST_NODE_TYPES.Literal && typeof node.value === "string") {
    return node.value;
  }
  if (node.type !== AST_NODE_TYPES.TemplateLiteral) return null;
  const [first] = node.quasis;
  const prefix = first?.value.cooked;
  if (prefix == null) return null;
  if (node.expressions.length === EMPTY_COUNT) return prefix;
  return PATH_SEPARATOR.test(prefix) ? prefix : null;
};
const EMPTY_COUNT = 0;
const isRelativeLiteral = (node: TSESTree.Node): boolean => {
  const value = literalPath(node);
  return (
    value != null &&
    !path.posix.isAbsolute(value) &&
    !path.win32.isAbsolute(value)
  );
};

const hasRelativeCallbackInput = (
  callback:
    | TSESTree.ArrowFunctionExpression
    | TSESTree.FunctionDeclaration
    | TSESTree.FunctionExpression,
  sourceCode: TSESLint.SourceCode,
): boolean => {
  const call = callback.parent;
  if (
    call.type !== AST_NODE_TYPES.CallExpression ||
    call.callee.type !== AST_NODE_TYPES.MemberExpression
  ) {
    return false;
  }
  const [argument] = call.arguments;
  // eslint-disable-next-line sonarjs/different-types-comparison -- The callback type includes FunctionDeclaration, so neither type contains the other, but arrow functions and function expressions match.
  if (argument !== callback) return false;
  const method = getStaticPropertyName(call.callee);
  if (method !== "map" && method !== "forEach") return false;
  const array = constValue(call.callee.object, sourceCode);
  return (
    array.type === AST_NODE_TYPES.ArrayExpression &&
    array.elements.some(
      (element) => element != null && isRelativeLiteral(element),
    )
  );
};

const isRelativeCallbackParameter = (
  node: Extract<TSESTree.Node, { type: "Identifier" }>,
  sourceCode: TSESLint.SourceCode,
): boolean => {
  const variable = getReferencedVariable(node, sourceCode);
  const definitions = variable?.defs ?? [];
  for (const definition of definitions) {
    const callback = definition.node;
    if (
      definition.type !== TSESLint.Scope.DefinitionType.Parameter ||
      !isFunction(callback)
    ) {
      continue;
    }
    const [parameter] = callback.params;
    if (parameter !== definition.name) continue;
    if (hasRelativeCallbackInput(callback, sourceCode)) return true;
  }
  return false;
};

const isRecursive = (argument: TSESTree.Node | undefined): boolean =>
  argument?.type === AST_NODE_TYPES.ObjectExpression &&
  argument.properties.some(
    (property) =>
      property.type === AST_NODE_TYPES.Property &&
      getHttpPropertyName(property) === "recursive" &&
      property.value.type === AST_NODE_TYPES.Literal &&
      property.value.value === true,
  );

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Anchor recursive removals to the script location." },
    messages: {
      relative:
        'This recursive removal uses a working-directory-relative path, so running the script elsewhere can delete unrelated files. Anchor the path to the script: `rm(path.join(import.meta.dirname, "..", target), { recursive: true });`.',
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const [argument, options] = node.arguments;
        if (!isRecursive(options)) return;
        const isRemoval = FILESYSTEM_MODULES.some((source) => {
          const name = importedName(node.callee, source, context.sourceCode);
          return name === "rm" || name === "rmSync";
        });
        if (!isRemoval || argument == null) return;
        const value = constValue(argument, context.sourceCode);
        if (
          isRelativeLiteral(value) ||
          (value.type === AST_NODE_TYPES.Identifier &&
            isRelativeCallbackParameter(value, context.sourceCode))
        ) {
          context.report({ node, messageId: "relative" });
        }
      },
    };
  },
});
