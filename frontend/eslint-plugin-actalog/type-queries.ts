import type { TSESLint, TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES, ESLintUtils } from "@typescript-eslint/utils";
import ts from "typescript";

import { getStaticPropertyName } from "./utilities.ts";

export type RuleContext = Readonly<TSESLint.RuleContext<string, []>>;

type TypeMatch = "inconclusive" | "match" | "no-match";

type ModuleExports = Readonly<{
  moduleName: string;
  exportNames: readonly string[];
}>;

type ModuleExport = Readonly<{
  moduleName: string;
  exportName: string;
}>;

// ESLint creates one context for each rule and each linted file. The cache
// keeps a module lookup for the duration of that file.
const moduleSymbolCache = new WeakMap<
  RuleContext,
  Map<string, ts.Symbol | undefined>
>();

const resolveModuleSymbol = (
  context: RuleContext,
  program: ts.Program,
  moduleName: string,
): ts.Symbol | undefined => {
  const checker = program.getTypeChecker();
  const { resolvedModule } = ts.resolveModuleName(
    moduleName,
    context.filename,
    program.getCompilerOptions(),
    ts.sys,
  );
  const sourceFile =
    resolvedModule == null
      ? undefined
      : program.getSourceFile(resolvedModule.resolvedFileName);
  const fileSymbol =
    sourceFile == null ? undefined : checker.getSymbolAtLocation(sourceFile);
  return (
    fileSymbol ??
    checker
      .getAmbientModules()
      .find((candidate) => candidate.name === `"${moduleName}"`)
  );
};

const getModuleSymbol = (
  context: RuleContext,
  program: ts.Program,
  moduleName: string,
): ts.Symbol | undefined => {
  let modules = moduleSymbolCache.get(context);
  if (modules == null) {
    modules = new Map();
    moduleSymbolCache.set(context, modules);
  }
  if (!modules.has(moduleName)) {
    modules.set(moduleName, resolveModuleSymbol(context, program, moduleName));
  }
  return modules.get(moduleName);
};

// `getAliasedSymbol` follows the full chain of imports and re-exports.
const resolveAlias = (symbol: ts.Symbol, checker: ts.TypeChecker): ts.Symbol =>
  (symbol.flags & ts.SymbolFlags.Alias) === 0
    ? symbol
    : checker.getAliasedSymbol(symbol);

// Returns the declarations of the exports after re-exports, or `undefined`
// when one export does not resolve.
const getExportDeclarations = (
  context: RuleContext,
  program: ts.Program,
  { moduleName, exportNames }: ModuleExports,
): ReadonlySet<ts.Node> | undefined => {
  const moduleSymbol = getModuleSymbol(context, program, moduleName);
  if (moduleSymbol == null) return undefined;
  const checker = program.getTypeChecker();
  const exports = checker.getExportsOfModule(moduleSymbol);
  const declarations = exportNames.map((exportName) => {
    const exported = exports.find((candidate) => candidate.name === exportName);
    if (exported == null) return [];
    return resolveAlias(exported, checker).declarations ?? [];
  });
  return declarations.some((group) => group.length === 0)
    ? undefined
    : new Set(declarations.flat());
};

const isWithinAny = (
  node: ts.Node,
  containers: ReadonlySet<ts.Node>,
): boolean =>
  containers.has(node) ||
  (!ts.isSourceFile(node) && isWithinAny(node.parent, containers));

const IGNORED_TYPE_FLAGS = ts.TypeFlags.Null | ts.TypeFlags.Undefined;
// The checker gives an error type the `any` flag. An instantiable type stays
// after the constraint step only when it has no constraint.
const INCONCLUSIVE_TYPE_FLAGS =
  ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.Instantiable;

const matchConstituents = (
  type: ts.Type,
  checker: ts.TypeChecker,
  isMatch: (constituent: ts.Type) => boolean,
): TypeMatch => {
  const constraint = checker.getBaseConstraintOfType(type) ?? type;
  const constituents = (
    constraint.isUnion() ? constraint.types : [constraint]
  ).filter((constituent) => (constituent.flags & IGNORED_TYPE_FLAGS) === 0);
  if (constituents.some((constituent) => isMatch(constituent))) return "match";
  return constituents.some(
    (constituent) => (constituent.flags & INCONCLUSIVE_TYPE_FLAGS) !== 0,
  )
    ? "inconclusive"
    : "no-match";
};

export const matchAssignableToGlobalType = (
  node: TSESTree.Node,
  context: RuleContext,
  typeName: string,
): TypeMatch => {
  const services = ESLintUtils.getParserServices(context, true);
  if (services.program == null) return "inconclusive";
  const checker = services.program.getTypeChecker();
  const symbol = checker.resolveName(
    typeName,
    undefined,
    ts.SymbolFlags.Type,
    false,
  );
  if (symbol == null) return "inconclusive";
  const target = checker.getDeclaredTypeOfSymbol(symbol);
  return matchConstituents(
    services.getTypeAtLocation(node),
    checker,
    (constituent) =>
      (constituent.flags & INCONCLUSIVE_TYPE_FLAGS) === 0 &&
      checker.isTypeAssignableTo(constituent, target),
  );
};

type ValueQuery = Readonly<{
  checker: ts.TypeChecker;
  targets: ReadonlySet<ts.Node>;
  visited: Set<ts.Type>;
}>;

const hasTargetType = (type: ts.Type, query: ValueQuery): boolean => {
  if (query.visited.has(type)) return false;
  query.visited.add(type);
  if (type.isIntersection()) {
    return type.types.some((part) => hasTargetType(part, query));
  }
  const symbol = type.getSymbol();
  // A class constructor shares its symbol with the instance type.
  if (symbol == null || type === query.checker.getTypeOfSymbol(symbol)) {
    return false;
  }
  if (
    (symbol.declarations ?? []).some((declaration) =>
      query.targets.has(declaration),
    )
  ) {
    return true;
  }
  const declaredType = query.checker.getDeclaredTypeOfSymbol(symbol);
  return (
    declaredType.isClassOrInterface() &&
    query.checker
      .getBaseTypes(declaredType)
      .some((base) => hasTargetType(base, query))
  );
};

export const matchValueFromModule = (
  node: TSESTree.Node,
  context: RuleContext,
  moduleExports: ModuleExports,
): TypeMatch => {
  const services = ESLintUtils.getParserServices(context, true);
  if (services.program == null) return "inconclusive";
  const targets = getExportDeclarations(
    context,
    services.program,
    moduleExports,
  );
  if (targets == null) return "inconclusive";
  const checker = services.program.getTypeChecker();
  return matchConstituents(
    services.getTypeAtLocation(node),
    checker,
    (constituent) =>
      hasTargetType(constituent, { checker, targets, visited: new Set() }),
  );
};

type MemberQuery = Readonly<{
  checker: ts.TypeChecker;
  memberName: string;
  targets: ReadonlySet<ts.Node>;
  // Circular base types are a type error, but the rule must still finish.
  visited: Set<ts.Node>;
}>;

// An inherited member and a member of a homomorphic mapped type keep the
// declaration of the original member.
const hasTargetMember = (type: ts.Type, query: MemberQuery): boolean => {
  const property = query.checker.getPropertyOfType(
    query.checker.getApparentType(type),
    query.memberName,
  );
  return (property?.declarations ?? []).some(
    (declaration) =>
      isWithinAny(declaration, query.targets) ||
      doesOverrideTargetMember(declaration, query),
  );
};

// A sub-interface or a subclass can declare an inherited member again. That
// declaration lies outside the target, so the query also checks the extended
// base types.
const doesOverrideTargetMember = (
  declaration: ts.Declaration,
  query: MemberQuery,
): boolean => {
  const owner = declaration.parent;
  if (
    query.visited.has(owner) ||
    (!ts.isInterfaceDeclaration(owner) && !ts.isClassLike(owner))
  ) {
    return false;
  }
  query.visited.add(owner);
  return (owner.heritageClauses ?? [])
    .filter((clause) => clause.token === ts.SyntaxKind.ExtendsKeyword)
    .flatMap((clause) => clause.types)
    .some((base) =>
      hasTargetMember(query.checker.getTypeAtLocation(base), query),
    );
};

export const matchMemberFromModule = (
  node: TSESTree.MemberExpression,
  context: RuleContext,
  moduleExports: ModuleExports,
): TypeMatch => {
  // A configuration without type information keeps the syntactic result.
  const services = ESLintUtils.getParserServices(context, true);
  if (services.program == null) return "inconclusive";
  const memberName = getStaticPropertyName(node);
  const targets = getExportDeclarations(
    context,
    services.program,
    moduleExports,
  );
  if (memberName == null || targets == null) return "inconclusive";
  const checker = services.program.getTypeChecker();
  return matchConstituents(
    services.getTypeAtLocation(node.object),
    checker,
    (constituent) =>
      hasTargetMember(constituent, {
        checker,
        memberName,
        targets,
        visited: new Set(),
      }),
  );
};

const getNodeSymbol = (
  node: TSESTree.Node,
  context: RuleContext,
): ts.Symbol | undefined => {
  const services = ESLintUtils.getParserServices(context);
  const property = node.parent;
  // A shorthand key shares its TypeScript node with the local binding.
  if (
    node.type === AST_NODE_TYPES.Identifier &&
    property?.type === AST_NODE_TYPES.Property &&
    property.shorthand &&
    property.key === node &&
    property.parent.type === AST_NODE_TYPES.ObjectPattern
  ) {
    return services.getTypeAtLocation(property.parent).getProperty(node.name);
  }
  return services.program
    .getTypeChecker()
    .getSymbolAtLocation(services.esTreeNodeToTSNodeMap.get(node));
};

const getExportSymbol = (
  context: RuleContext,
  program: ts.Program,
  { moduleName, exportName }: ModuleExport,
): ts.Symbol | undefined => {
  const moduleSymbol = getModuleSymbol(context, program, moduleName);
  if (moduleSymbol == null) return undefined;
  const checker = program.getTypeChecker();
  const exported = checker
    .getExportsOfModule(moduleSymbol)
    .find((candidate) => candidate.name === exportName);
  return exported == null ? undefined : resolveAlias(exported, checker);
};

export const hasModuleExportType = (
  node: TSESTree.Node,
  context: RuleContext,
  moduleExport: ModuleExport,
): boolean => {
  const services = ESLintUtils.getParserServices(context, true);
  if (services.program == null) return false;
  const exported = getExportSymbol(context, services.program, moduleExport);
  if (exported == null) return false;
  const type = services.getTypeAtLocation(node);
  return (
    (type.flags & INCONCLUSIVE_TYPE_FLAGS) === 0 &&
    type === services.program.getTypeChecker().getTypeOfSymbol(exported)
  );
};

// A wrapper or a binding with the same name is a different symbol. A
// configuration without type information gives `false`.
export const isModuleExport = (
  node: TSESTree.Node,
  context: RuleContext,
  moduleExport: ModuleExport,
): boolean => {
  const services = ESLintUtils.getParserServices(context, true);
  if (services.program == null) return false;
  const exported = getExportSymbol(context, services.program, moduleExport);
  const symbol = getNodeSymbol(node, context);
  return (
    exported != null &&
    symbol != null &&
    resolveAlias(symbol, services.program.getTypeChecker()) === exported
  );
};
