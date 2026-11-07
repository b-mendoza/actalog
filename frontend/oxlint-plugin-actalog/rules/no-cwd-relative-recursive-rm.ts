import path from "node:path";

import type { ESTree, SourceCode } from "@oxlint/plugins";
import { defineRule } from "@oxlint/plugins";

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

const literalPath = (node: ESTree.Node): string | null => {
  if (node.type === "Literal" && typeof node.value === "string") {
    return node.value;
  }
  if (node.type !== "TemplateLiteral") return null;
  const [first] = node.quasis;
  const prefix = first?.value.cooked;
  if (prefix == null) return null;
  if (node.expressions.length === EMPTY_COUNT) return prefix;
  return PATH_SEPARATOR.test(prefix) ? prefix : null;
};
const EMPTY_COUNT = 0;
const isRelativeLiteral = (node: ESTree.Node): boolean => {
  const value = literalPath(node);
  return (
    value != null &&
    !path.posix.isAbsolute(value) &&
    !path.win32.isAbsolute(value)
  );
};

const hasRelativeCallbackInput = (
  callback: ESTree.ArrowFunctionExpression | ESTree.Function,
  sourceCode: SourceCode,
): boolean => {
  const call = callback.parent;
  if (
    call.type !== "CallExpression" ||
    call.callee.type !== "MemberExpression"
  ) {
    return false;
  }
  const [argument] = call.arguments;
  if (argument !== callback) return false;
  const method = getStaticPropertyName(call.callee);
  if (method !== "map" && method !== "forEach") return false;
  const array = constValue(call.callee.object, sourceCode);
  return (
    array.type === "ArrayExpression" &&
    array.elements.some(
      (element) => element != null && isRelativeLiteral(element),
    )
  );
};

const isRelativeCallbackParameter = (
  node: Extract<ESTree.Node, { type: "Identifier" }>,
  sourceCode: SourceCode,
): boolean => {
  const variable = getReferencedVariable(node, sourceCode);
  const definitions = variable?.defs ?? [];
  for (const definition of definitions) {
    const callback = definition.node;
    if (definition.type !== "Parameter" || !isFunction(callback)) {
      continue;
    }
    const [parameter] = callback.params;
    if (parameter !== definition.name) continue;
    if (hasRelativeCallbackInput(callback, sourceCode)) return true;
  }
  return false;
};

const isRecursive = (argument: ESTree.Node | undefined): boolean =>
  argument?.type === "ObjectExpression" &&
  argument.properties.some(
    (property) =>
      property.type === "Property" &&
      getHttpPropertyName(property) === "recursive" &&
      property.value.type === "Literal" &&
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
          (value.type === "Identifier" &&
            isRelativeCallbackParameter(value, context.sourceCode))
        ) {
          context.report({ node, messageId: "relative" });
        }
      },
    };
  },
});
