import type {
  ParserServicesWithTypeInformation,
  TSESLint,
  TSESTree,
} from "@typescript-eslint/utils";
import { AST_NODE_TYPES, ESLintUtils } from "@typescript-eslint/utils";
import ts from "typescript";

import {
  constValue,
  getReferencedVariable,
  getRuntimeImportDeclaration,
  getStaticPropertyName,
  importedName,
} from "./utilities.ts";

export type RuleContext = Readonly<TSESLint.RuleContext<string, []>>;

type ModuleExports = Readonly<{
  moduleName: string;
  exportNames: readonly string[];
}>;

type ModuleExport = Readonly<{
  moduleName: string;
  exportName: string;
}>;

// ESLint creates one context for each rule and each linted file. The cache
// keeps module and export lookups for the duration of that file.
const moduleSymbolCache = new WeakMap<
  RuleContext,
  Map<string, ts.Symbol | undefined>
>();

const getSymbolCache = (
  context: RuleContext,
): Map<string, ts.Symbol | undefined> => {
  let cache = moduleSymbolCache.get(context);
  if (cache == null) {
    cache = new Map();
    moduleSymbolCache.set(context, cache);
  }
  return cache;
};

export const getTypeServices = (
  context: RuleContext,
): ParserServicesWithTypeInformation | null => {
  const { parserServices } = context.sourceCode;
  return parserServices?.esTreeNodeToTSNodeMap == null ||
    parserServices.tsNodeToESTreeNodeMap == null ||
    parserServices.program == null
    ? null
    : ESLintUtils.getParserServices(context, false);
};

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
  const cache = getSymbolCache(context);
  const key = `module:${moduleName}`;
  if (!cache.has(key)) {
    cache.set(key, resolveModuleSymbol(context, program, moduleName));
  }
  return cache.get(key);
};

// `getAliasedSymbol` follows the full chain of imports and re-exports.
const resolveAlias = (symbol: ts.Symbol, checker: ts.TypeChecker): ts.Symbol =>
  (symbol.flags & ts.SymbolFlags.Alias) === 0
    ? symbol
    : checker.getAliasedSymbol(symbol);

export const getExportSymbol = (
  context: RuleContext,
  program: ts.Program,
  { moduleName, exportName }: ModuleExport,
): ts.Symbol | undefined => {
  const cache = getSymbolCache(context);
  const key = `export:${moduleName}\0${exportName}`;
  if (cache.has(key)) return cache.get(key);
  const moduleSymbol = getModuleSymbol(context, program, moduleName);
  if (moduleSymbol == null) {
    cache.set(key, undefined);
    return undefined;
  }
  const checker = program.getTypeChecker();
  const exported = checker.tryGetMemberInModuleExports(
    exportName,
    moduleSymbol,
  );
  const resolved =
    exported == null ? undefined : resolveAlias(exported, checker);
  cache.set(key, resolved);
  return resolved;
};

// Returns the declarations of the exports after re-exports, or `undefined`
// when one export does not resolve.
const getExportDeclarations = (
  context: RuleContext,
  program: ts.Program,
  { moduleName, exportNames }: ModuleExports,
): ReadonlySet<ts.Node> | undefined => {
  const declarations = exportNames.map(
    (exportName) =>
      getExportSymbol(context, program, { moduleName, exportName })
        ?.declarations ?? [],
  );
  return declarations.some((group) => group.length === 0)
    ? undefined
    : new Set(declarations.flat());
};

const IGNORED_TYPE_FLAGS = ts.TypeFlags.Null | ts.TypeFlags.Undefined;
// The checker gives an error type the `any` flag. An instantiable type stays
// after the constraint step only when it has no constraint.
const INCONCLUSIVE_TYPE_FLAGS =
  ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.Instantiable;

export const constituentsOf = (type: ts.Type) => {
  const constraint = type.getConstraint() ?? type;
  return (constraint.isUnion() ? constraint.types : [constraint]).filter(
    (part) => (part.flags & IGNORED_TYPE_FLAGS) === 0,
  );
};

export const isInconclusiveType = (type: ts.Type): boolean =>
  (type.flags & INCONCLUSIVE_TYPE_FLAGS) !== 0;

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
      ts.findAncestor(declaration, (node) => query.targets.has(node)) != null ||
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
    // The heritage type describes the instance, not the static side.
    (ts.getCombinedModifierFlags(declaration) & ts.ModifierFlags.Static) !==
      0 ||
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

export const getMemberName = (
  member: TSESTree.MemberExpression,
  context: RuleContext,
): string | null => {
  const staticName = getStaticPropertyName(member);
  if (staticName != null || !member.computed) return staticName;
  const services = getTypeServices(context);
  if (services == null) return null;
  const type = services.getTypeAtLocation(member.property);
  const resolved = type.getConstraint() ?? type;
  return resolved.isStringLiteral() ? resolved.value : null;
};

type TypeMemberTarget = Readonly<
  ModuleExports & {
    memberName: string;
  }
>;

export const matchTypeMemberFromModule = (
  node: TSESTree.Node,
  context: RuleContext,
  { moduleName, exportNames, memberName }: TypeMemberTarget,
): "inconclusive" | "match" | "no-match" => {
  // A configuration without type information keeps the syntactic result.
  const services = getTypeServices(context);
  if (services == null) return "inconclusive";
  const targets = getExportDeclarations(context, services.program, {
    moduleName,
    exportNames,
  });
  if (targets == null) return "inconclusive";
  const checker = services.program.getTypeChecker();
  const parts = constituentsOf(services.getTypeAtLocation(node));
  if (
    parts.some((part) =>
      hasTargetMember(part, {
        checker,
        memberName,
        targets,
        visited: new Set(),
      }),
    )
  ) {
    return "match";
  }
  return parts.some((part) => isInconclusiveType(part))
    ? "inconclusive"
    : "no-match";
};

export const matchMemberFromModule = (
  node: TSESTree.MemberExpression,
  context: RuleContext,
  moduleExports: ModuleExports,
): "inconclusive" | "match" | "no-match" => {
  const memberName = getMemberName(node, context);
  return memberName == null
    ? "inconclusive"
    : matchTypeMemberFromModule(node.object, context, {
        ...moduleExports,
        memberName,
      });
};

// The checker does not resolve a symbol for the whole bracket access.
const getComputedMemberSymbol = (
  member: TSESTree.MemberExpression,
  context: RuleContext,
  services: ParserServicesWithTypeInformation,
): ts.Symbol | undefined => {
  const name = getMemberName(member, context);
  return name == null
    ? undefined
    : services.getTypeAtLocation(member.object).getProperty(name);
};

const getNodeSymbol = (
  node: TSESTree.Node,
  services: ParserServicesWithTypeInformation,
): ts.Symbol | undefined => {
  const property = node.parent;
  // A shorthand key shares its TypeScript node with the local binding.
  return node.type === AST_NODE_TYPES.Identifier &&
    property?.type === AST_NODE_TYPES.Property &&
    property.shorthand &&
    property.key === node &&
    property.parent.type === AST_NODE_TYPES.ObjectPattern
    ? services.getTypeAtLocation(property.parent).getProperty(node.name)
    : services.getSymbolAtLocation(node);
};

// A wrapper or a binding with the same name is a different symbol. A
// configuration without type information gives `false`.
export const isModuleExport = (
  node: TSESTree.Node,
  context: RuleContext,
  moduleExport: ModuleExport,
): boolean => {
  const services = getTypeServices(context);
  if (services == null) return false;
  const exported = getExportSymbol(context, services.program, moduleExport);
  const symbol =
    node.type === AST_NODE_TYPES.MemberExpression && node.computed
      ? getComputedMemberSymbol(node, context, services)
      : getNodeSymbol(node, services);
  return (
    exported != null &&
    symbol != null &&
    resolveAlias(symbol, services.program.getTypeChecker()) === exported
  );
};

const getRootBinding = (
  expression: TSESTree.Node,
  sourceCode: TSESLint.SourceCode,
  seen = new Set<TSESLint.Scope.Variable>(),
): TSESLint.Scope.Variable | null => {
  const node = constValue(expression, sourceCode, seen);
  if (node.type === AST_NODE_TYPES.MemberExpression) {
    return getRootBinding(node.object, sourceCode, seen);
  }
  return node.type === AST_NODE_TYPES.Identifier
    ? getReferencedVariable(node, sourceCode)
    : null;
};

const hasImportRoot = (
  node: TSESTree.Node,
  sourceCode: TSESLint.SourceCode,
): boolean => {
  const root = getRootBinding(node, sourceCode);
  return (
    root?.defs.some(
      (definition) => getRuntimeImportDeclaration(definition) != null,
    ) === true
  );
};

export const doesReferToModuleExport = (
  node: TSESTree.Node,
  context: RuleContext,
  moduleExport: ModuleExport,
): boolean => {
  const { sourceCode } = context;
  if (
    importedName(node, moduleExport.moduleName, sourceCode) ===
    moduleExport.exportName
  ) {
    return true;
  }
  const resolved = constValue(node, sourceCode);
  return (
    hasImportRoot(resolved, sourceCode) &&
    isModuleExport(resolved, context, moduleExport)
  );
};
