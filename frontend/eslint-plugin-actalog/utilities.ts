import type { TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES, ASTUtils } from "@typescript-eslint/utils";

const TEST_FILE_PATH_PATTERN = /\.test\.[cm]?[jt]sx?$/v;
const EMPTY_ITEM_COUNT = 0;

export const isTransparentExpression = (node: TSESTree.Node) =>
  node.type === AST_NODE_TYPES.TSAsExpression ||
  node.type === AST_NODE_TYPES.TSSatisfiesExpression ||
  node.type === AST_NODE_TYPES.TSNonNullExpression ||
  node.type === AST_NODE_TYPES.TSTypeAssertion ||
  node.type === AST_NODE_TYPES.TSInstantiationExpression ||
  node.type === AST_NODE_TYPES.ChainExpression;

export const unwrapExpression = (node: TSESTree.Node): TSESTree.Node => {
  let expression = node;
  while (isTransparentExpression(expression)) ({ expression } = expression);
  return expression;
};

export const getRawPropertyName = (
  node: TSESTree.Node,
  isComputed: boolean,
): string | null => {
  if (!isComputed && node.type === AST_NODE_TYPES.Identifier) return node.name;
  return node.type === AST_NODE_TYPES.Literal && typeof node.value === "string"
    ? node.value
    : null;
};

export const getStaticPropertyName = (node: TSESTree.Node): string | null =>
  node.type === AST_NODE_TYPES.MemberExpression
    ? getRawPropertyName(node.property, node.computed)
    : null;

export const isTestFile = (filename: string): boolean =>
  TEST_FILE_PATH_PATTERN.test(filename.replaceAll("\\", "/"));

export const toProjectPath = (filename: string, cwd: string): string => {
  const normalizedFilename = filename.replaceAll("\\", "/");
  const normalizedCwd = cwd
    .replaceAll("\\", "/")
    .replaceAll(/(?<!\/)\/+$/gv, "");
  const prefix = `${normalizedCwd}/`;
  return normalizedFilename.startsWith(prefix)
    ? normalizedFilename.slice(prefix.length)
    : normalizedFilename;
};

export const isHttpExpressionWrapper = (node: TSESTree.Node) =>
  isTransparentExpression(node) && node.type !== AST_NODE_TYPES.TSTypeAssertion;

export const unwrapHttpExpression = (node: TSESTree.Node): TSESTree.Node => {
  let expression = node;
  while (isHttpExpressionWrapper(expression)) ({ expression } = expression);
  return expression;
};

export const getTemplatePrefix = (
  node: TSESTree.TemplateLiteral,
): string | null => {
  const [first] = node.quasis;
  return first?.value.cooked ?? null;
};

export const getObjectKeyName = (node: TSESTree.Property): string | null => {
  const key = unwrapHttpExpression(node.key);
  return key.type === AST_NODE_TYPES.TemplateLiteral &&
    key.expressions.length === EMPTY_ITEM_COUNT
    ? getTemplatePrefix(key)
    : getRawPropertyName(key, node.computed);
};

export const getLastDecisiveProperty = (
  object: TSESTree.ObjectExpression,
  name: string,
  readKey: (property: TSESTree.Property) => string | null,
): TSESTree.Property | null => {
  for (const property of object.properties.toReversed()) {
    if (property.type === AST_NODE_TYPES.SpreadElement) return null;
    const key = readKey(property);
    if (key == null) return null;
    if (key === name) return property;
  }
  return null;
};

export const functionOwner = (node: TSESTree.Node) => {
  let current = node;
  while (
    current.type !== AST_NODE_TYPES.Program &&
    !ASTUtils.isFunction(current)
  ) {
    current = current.parent;
  }
  return current;
};

export const isWithin = (
  node: TSESTree.Node,
  container: TSESTree.Node,
): boolean => {
  const [start, end] = node.range;
  const [containerStart, containerEnd] = container.range;
  return start >= containerStart && end <= containerEnd;
};
