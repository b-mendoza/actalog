import path from "node:path";

import type { TSESLint, TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";

import {
  constValue,
  firstParameterOwner,
  getReferencedVariable,
} from "../binding-resolution.ts";
import { defineRule } from "../define-rule.ts";
import { doesReferToModuleExport } from "../module-symbols.ts";
import { getObjectKeyName, getStaticPropertyName } from "../utilities.ts";

const REMOVAL_EXPORTS = [
  { moduleName: "node:fs/promises", exportName: "rm" },
  { moduleName: "node:fs", exportName: "rm" },
  { moduleName: "node:fs", exportName: "rmSync" },
  { moduleName: "fs/promises", exportName: "rm" },
  { moduleName: "fs", exportName: "rm" },
  { moduleName: "fs", exportName: "rmSync" },
] as const;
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
  callback: TSESTree.ArrowFunctionExpression | TSESTree.FunctionExpression,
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

const isRecursive = (argument: TSESTree.Node | undefined): boolean =>
  argument?.type === AST_NODE_TYPES.ObjectExpression &&
  argument.properties.some(
    (property) =>
      property.type === AST_NODE_TYPES.Property &&
      getObjectKeyName(property) === "recursive" &&
      property.value.type === AST_NODE_TYPES.Literal &&
      property.value.value === true,
  );

export default defineRule({
  meta: {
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
        const isRemoval = REMOVAL_EXPORTS.some((target) =>
          doesReferToModuleExport(node.callee, context, target),
        );
        if (!isRemoval || argument == null) return;
        const value = constValue(argument, context.sourceCode);
        if (
          isRelativeLiteral(value) ||
          (value.type === AST_NODE_TYPES.Identifier &&
            getReferencedVariable(value, context.sourceCode)?.defs.some(
              (definition) => {
                const owner = firstParameterOwner(definition);
                return (
                  owner != null &&
                  owner.type !== AST_NODE_TYPES.FunctionDeclaration &&
                  hasRelativeCallbackInput(owner, context.sourceCode)
                );
              },
            ) === true)
        ) {
          context.report({ node, messageId: "relative" });
        }
      },
    };
  },
});
