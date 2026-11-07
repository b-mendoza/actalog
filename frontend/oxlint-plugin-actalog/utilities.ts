import type {
  Definition,
  ESTree,
  Scope,
  SourceCode,
  Variable,
} from "@oxlint/plugins";

const API_ROUTE_PATH_PATTERN = /(?:^|\/)src\/routes\/api\/.*\.tsx?$/v;
const DOMAIN_SERVER_MODULE_PATH_PATTERN =
  /(?:^|\/)src\/.*\.mod\.server\.tsx?$/v;
const SERVER_FIXTURE_PATH_PATTERN = /(?:^|\/)fixtures\/.*server.*\.tsx?$/v;
const SHARED_DATABASE_SERVER_PATH_PATTERN =
  /(?:^|\/)src\/shared\/database\/.*\.server\.tsx?$/v;
const SHARED_MIDDLEWARE_PATH_PATTERN =
  /(?:^|\/)src\/shared\/middlewares\/.*\.tsx?$/v;
const TEST_FILE_PATH_PATTERN = /\.test\.[cm]?[jt]sx?$/v;

export const isTransparentExpression = (node: ESTree.Node) =>
  node.type === "TSAsExpression" ||
  node.type === "TSSatisfiesExpression" ||
  node.type === "TSNonNullExpression" ||
  node.type === "TSTypeAssertion" ||
  node.type === "TSInstantiationExpression" ||
  node.type === "ParenthesizedExpression" ||
  node.type === "ChainExpression";

export const unwrapExpression = (node: ESTree.Node): ESTree.Node => {
  let expression = node;
  while (isTransparentExpression(expression)) ({ expression } = expression);
  return expression;
};

export const getReferencedVariable = (
  node: Extract<ESTree.Node, { type: "Identifier" | "JSXIdentifier" }>,
  sourceCode: SourceCode,
): Variable | null => {
  // A type-only declaration can shadow the name without shadowing its value.
  // Switch discriminants can have their reference in an upper scope.
  let scope: Scope | null = sourceCode.getScope(node);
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
  definition: Definition,
): ESTree.Expression | null => {
  const declaration = getConstInitializedDeclarator(definition);
  return definition.type === "Variable" &&
    declaration?.node.id.type === "Identifier"
    ? declaration.initializer
    : null;
};

export const getRawPropertyName = (
  node: ESTree.Node,
  isComputed: boolean,
): string | null => {
  if (!isComputed && node.type === "Identifier") return node.name;
  return node.type === "Literal" && typeof node.value === "string"
    ? node.value
    : null;
};

export const getStaticPropertyName = (
  node: ESTree.Node | null | undefined,
): string | null =>
  node?.type === "MemberExpression"
    ? getRawPropertyName(node.property, node.computed)
    : null;

export const isFunction = (
  node: ESTree.Node | null | undefined,
): node is ESTree.ArrowFunctionExpression | ESTree.Function =>
  node?.type === "ArrowFunctionExpression" ||
  node?.type === "FunctionDeclaration" ||
  node?.type === "FunctionExpression";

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

export const unwrapHttpExpression = (node: ESTree.Node): ESTree.Node => {
  if (isTransparentExpression(node) && node.type !== "TSTypeAssertion") {
    return unwrapHttpExpression(node.expression);
  }
  return node;
};

const EMPTY_ITEM_COUNT = 0;

export const getTemplatePrefix = (
  node: ESTree.TemplateLiteral,
): string | null => {
  const [first] = node.quasis;
  return first?.value.cooked ?? null;
};

export const getHttpPropertyName = (
  node: Extract<ESTree.Node, { type: "Property" }>,
): string | null => {
  const key = unwrapHttpExpression(node.key);
  if (!node.computed && key.type === "Identifier") return key.name;
  if (key.type === "Literal" && typeof key.value === "string") return key.value;
  if (
    key.type === "TemplateLiteral" &&
    key.expressions.length === EMPTY_ITEM_COUNT
  ) {
    return getTemplatePrefix(key);
  }
  return null;
};

export const getRuntimeImportDeclaration = (
  definition: Definition,
): ESTree.ImportDeclaration | null => {
  if (definition.type !== "ImportBinding") return null;
  const declaration = definition.parent;
  if (
    declaration?.type !== "ImportDeclaration" ||
    declaration.importKind === "type" ||
    (definition.node.type === "ImportSpecifier" &&
      definition.node.importKind === "type")
  ) {
    return null;
  }
  return declaration;
};

export const getImportName = (definition: Definition, source: string) => {
  const declaration = getRuntimeImportDeclaration(definition);
  if (declaration?.source.value !== source) return null;
  if (definition.node.type === "ImportNamespaceSpecifier") return "*";
  if (definition.node.type !== "ImportSpecifier") return null;
  const { imported } = definition.node;
  return imported.type === "Identifier" ? imported.name : imported.value;
};

export const getConstInitializedDeclarator = (
  definition: Definition,
): {
  node: ESTree.VariableDeclarator;
  initializer: ESTree.Expression;
} | null => {
  const { node, parent } = definition;
  if (
    node.type !== "VariableDeclarator" ||
    parent?.type !== "VariableDeclaration" ||
    parent.kind !== "const" ||
    node.init == null
  ) {
    return null;
  }
  return { node, initializer: node.init };
};

export const getPatternPath = (
  identifier: ESTree.Node,
  pattern: ESTree.Node,
): readonly string[] | null => {
  if (identifier === pattern) return [];
  const { parent } = identifier;
  if (parent?.type !== "Property" || parent.value !== identifier) return null;
  const key = getHttpPropertyName(parent);
  if (key == null || parent.parent.type !== "ObjectPattern") return null;
  const path = getPatternPath(parent.parent, pattern);
  return path == null ? null : [...path, key];
};

export const functionOwner = (node: ESTree.Node): ESTree.Node => {
  let current = node;
  while (current.type !== "Program" && !isFunction(current)) {
    current = current.parent;
  }
  return current;
};

export const isGlobal = (
  node: ESTree.Node,
  name: string,
  sourceCode: SourceCode,
): boolean => {
  if (node.type !== "Identifier" || node.name !== name) return false;
  const variable = getReferencedVariable(node, sourceCode);
  return variable == null || variable.defs.length === EMPTY_ITEM_COUNT;
};

export const constValue = (
  expression: ESTree.Node,
  sourceCode: SourceCode,
  seen = new Set<Variable>(),
): ESTree.Node => {
  const node = unwrapExpression(expression);
  if (node.type !== "Identifier") return node;
  const variable = getReferencedVariable(node, sourceCode);
  if (variable == null || seen.has(variable)) return node;
  seen.add(variable);
  for (const definition of variable.defs) {
    const value = getConstDeclaratorInitializer(definition);
    if (value != null) return constValue(value, sourceCode, seen);
  }
  return node;
};

export const importedName = (
  expression: ESTree.Node,
  source: string,
  sourceCode: SourceCode,
): string | null => {
  const node = constValue(expression, sourceCode);
  if (node.type === "MemberExpression") {
    return importedName(node.object, source, sourceCode) === "*"
      ? getStaticPropertyName(node)
      : null;
  }
  if (node.type !== "Identifier") return null;
  const variable = getReferencedVariable(node, sourceCode);
  const definitions = variable?.defs ?? [];
  for (const definition of definitions) {
    const name = getImportName(definition, source);
    if (name != null) return name;
  }
  return null;
};

export const isWithin = (
  node: ESTree.Node,
  container: ESTree.Node,
): boolean => {
  const [start, end] = node.range;
  const [containerStart, containerEnd] = container.range;
  return start >= containerStart && end <= containerEnd;
};
