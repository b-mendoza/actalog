import type { TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES, TSESLint } from "@typescript-eslint/utils";

const API_ROUTE_PATH_PATTERN = /(?:^|\/)src\/routes\/api\/.*\.tsx?$/v;
const DOMAIN_SERVER_MODULE_PATH_PATTERN =
  /(?:^|\/)src\/.*\.mod\.server\.tsx?$/v;
const SERVER_FIXTURE_PATH_PATTERN = /(?:^|\/)fixtures\/.*server.*\.tsx?$/v;
const SHARED_DATABASE_SERVER_PATH_PATTERN =
  /(?:^|\/)src\/shared\/database\/.*\.server\.tsx?$/v;
const SHARED_MIDDLEWARE_PATH_PATTERN =
  /(?:^|\/)src\/shared\/middlewares\/.*\.tsx?$/v;
const TEST_FILE_PATH_PATTERN = /\.test\.[cm]?[jt]sx?$/v;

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

export const getReferencedVariable = (
  node: Extract<TSESTree.Node, { type: "Identifier" | "JSXIdentifier" }>,
  sourceCode: TSESLint.SourceCode,
): TSESLint.Scope.Variable | null => {
  // A type-only declaration can shadow the name without shadowing its value.
  // Switch discriminants can have their reference in an upper scope.
  let scope: TSESLint.Scope.Scope | null = sourceCode.getScope(node);
  while (scope != null) {
    const reference = scope.references.find(
      (candidate) => candidate.identifier === node,
    );
    if (reference != null) return reference.resolved;
    scope = scope.upper;
  }
  return null;
};

export const getConstDeclaratorInitializer = (
  definition: TSESLint.Scope.Definition,
): TSESTree.Expression | null => {
  const declaration = getConstInitializedDeclarator(definition);
  return definition.type === TSESLint.Scope.DefinitionType.Variable &&
    declaration?.node.id.type === AST_NODE_TYPES.Identifier
    ? declaration.initializer
    : null;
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

export const getStaticPropertyName = (
  node: TSESTree.Node | null | undefined,
): string | null =>
  node?.type === AST_NODE_TYPES.MemberExpression
    ? getRawPropertyName(node.property, node.computed)
    : null;

export const isFunction = (
  node: TSESTree.Node | null | undefined,
): node is
  | TSESTree.ArrowFunctionExpression
  | TSESTree.FunctionDeclaration
  | TSESTree.FunctionExpression =>
  node?.type === AST_NODE_TYPES.ArrowFunctionExpression ||
  node?.type === AST_NODE_TYPES.FunctionDeclaration ||
  node?.type === AST_NODE_TYPES.FunctionExpression;

export const isTestFile = (filename: string): boolean =>
  TEST_FILE_PATH_PATTERN.test(filename.replaceAll("\\", "/"));

export const isServerModule = (filename: string, cwd: string): boolean => {
  const path = toProjectPath(filename, cwd);
  return (
    DOMAIN_SERVER_MODULE_PATH_PATTERN.test(path) ||
    SHARED_DATABASE_SERVER_PATH_PATTERN.test(path) ||
    API_ROUTE_PATH_PATTERN.test(path) ||
    SHARED_MIDDLEWARE_PATH_PATTERN.test(path) ||
    SERVER_FIXTURE_PATH_PATTERN.test(path)
  );
};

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

export const unwrapHttpExpression = (node: TSESTree.Node): TSESTree.Node => {
  if (
    isTransparentExpression(node) &&
    node.type !== AST_NODE_TYPES.TSTypeAssertion
  ) {
    return unwrapHttpExpression(node.expression);
  }
  return node;
};

const EMPTY_ITEM_COUNT = 0;

export const getTemplatePrefix = (
  node: TSESTree.TemplateLiteral,
): string | null => {
  const [first] = node.quasis;
  return first?.value.cooked ?? null;
};

export const getHttpPropertyName = (
  node: Extract<TSESTree.Node, { type: "Property" }>,
): string | null => {
  const key = unwrapHttpExpression(node.key);
  if (!node.computed && key.type === AST_NODE_TYPES.Identifier) return key.name;
  if (key.type === AST_NODE_TYPES.Literal && typeof key.value === "string") {
    return key.value;
  }
  if (
    key.type === AST_NODE_TYPES.TemplateLiteral &&
    key.expressions.length === EMPTY_ITEM_COUNT
  ) {
    return getTemplatePrefix(key);
  }
  return null;
};

export const getRuntimeImportDeclaration = (
  definition: TSESLint.Scope.Definition,
): TSESTree.ImportDeclaration | null => {
  if (definition.type !== TSESLint.Scope.DefinitionType.ImportBinding) {
    return null;
  }
  const declaration = definition.parent;
  if (
    declaration.type !== AST_NODE_TYPES.ImportDeclaration ||
    declaration.importKind === "type" ||
    (definition.node.type === AST_NODE_TYPES.ImportSpecifier &&
      definition.node.importKind === "type")
  ) {
    return null;
  }
  return declaration;
};

export const getImportName = (
  definition: TSESLint.Scope.Definition,
  source: string,
) => {
  const declaration = getRuntimeImportDeclaration(definition);
  if (declaration?.source.value !== source) return null;
  if (definition.node.type === AST_NODE_TYPES.ImportNamespaceSpecifier) {
    return "*";
  }
  if (definition.node.type !== AST_NODE_TYPES.ImportSpecifier) return null;
  const { imported } = definition.node;
  return imported.type === AST_NODE_TYPES.Identifier
    ? imported.name
    : imported.value;
};

export const getConstInitializedDeclarator = (
  definition: TSESLint.Scope.Definition,
): {
  node: TSESTree.VariableDeclarator;
  initializer: TSESTree.Expression;
} | null => {
  const { node, parent } = definition;
  if (
    node.type !== AST_NODE_TYPES.VariableDeclarator ||
    parent?.type !== AST_NODE_TYPES.VariableDeclaration ||
    parent.kind !== "const" ||
    node.init == null
  ) {
    return null;
  }
  return { node, initializer: node.init };
};

export const getPatternPath = (
  identifier: TSESTree.Node,
  pattern: TSESTree.Node,
): readonly string[] | null => {
  if (identifier === pattern) return [];
  const { parent } = identifier;
  if (parent?.type !== AST_NODE_TYPES.Property || parent.value !== identifier) {
    return null;
  }
  const key = getHttpPropertyName(parent);
  if (key == null || parent.parent.type !== AST_NODE_TYPES.ObjectPattern) {
    return null;
  }
  const path = getPatternPath(parent.parent, pattern);
  return path == null ? null : [...path, key];
};

export const functionOwner = (node: TSESTree.Node): TSESTree.Node => {
  let current = node;
  while (current.type !== AST_NODE_TYPES.Program && !isFunction(current)) {
    current = current.parent;
  }
  return current;
};

export const isGlobal = (
  node: TSESTree.Node,
  name: string,
  sourceCode: TSESLint.SourceCode,
): boolean => {
  if (node.type !== AST_NODE_TYPES.Identifier || node.name !== name) {
    return false;
  }
  const variable = getReferencedVariable(node, sourceCode);
  return variable == null || variable.defs.length === EMPTY_ITEM_COUNT;
};

export const constValue = (
  expression: TSESTree.Node,
  sourceCode: TSESLint.SourceCode,
  seen = new Set<TSESLint.Scope.Variable>(),
): TSESTree.Node => {
  const node = unwrapExpression(expression);
  if (node.type !== AST_NODE_TYPES.Identifier) return node;
  const variable = getReferencedVariable(node, sourceCode);
  if (variable == null || seen.has(variable)) return node;
  seen.add(variable);
  for (const definition of variable.defs) {
    const value = getConstDeclaratorInitializer(definition);
    if (value != null) return constValue(value, sourceCode, seen);
  }
  return node;
};

export const directImportName = (
  identifier: TSESTree.Identifier,
  source: string,
  sourceCode: TSESLint.SourceCode,
): string | null => {
  const definitions = getReferencedVariable(identifier, sourceCode)?.defs ?? [];
  for (const definition of definitions) {
    const name = getImportName(definition, source);
    if (name != null) return name;
  }
  return null;
};

export const importedName = (
  expression: TSESTree.Node,
  source: string,
  sourceCode: TSESLint.SourceCode,
): string | null => {
  const node = constValue(expression, sourceCode);
  if (node.type === AST_NODE_TYPES.MemberExpression) {
    return importedName(node.object, source, sourceCode) === "*"
      ? getStaticPropertyName(node)
      : null;
  }
  return node.type === AST_NODE_TYPES.Identifier
    ? directImportName(node, source, sourceCode)
    : null;
};

export const isWithin = (
  node: TSESTree.Node,
  container: TSESTree.Node,
): boolean => {
  const [start, end] = node.range;
  const [containerStart, containerEnd] = container.range;
  return start >= containerStart && end <= containerEnd;
};
