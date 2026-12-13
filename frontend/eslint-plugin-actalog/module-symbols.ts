import type {
  ParserServicesWithTypeInformation,
  TSESLint,
  TSESTree,
} from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";
import ts from "typescript";

import { constValue } from "./binding-resolution.ts";
import {
  getImportChain,
  getRuntimeImportDeclaration,
  importedName,
} from "./imports.ts";
import { getStaticPropertyName } from "./utilities.ts";

export type RuleContext = Readonly<TSESLint.RuleContext<string, []>>;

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

const hasTypeServices = (
  services: TSESLint.SourceCode["parserServices"],
): services is ParserServicesWithTypeInformation =>
  services?.esTreeNodeToTSNodeMap != null &&
  services.tsNodeToESTreeNodeMap != null &&
  services.program != null;

export const getTypeServices = (
  context: RuleContext,
): ParserServicesWithTypeInformation | null => {
  const { parserServices } = context.sourceCode;
  return hasTypeServices(parserServices) ? parserServices : null;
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
  let cache = moduleSymbolCache.get(context);
  if (cache == null) {
    cache = new Map();
    moduleSymbolCache.set(context, cache);
  }
  const exportKey = `export:${moduleName}\0${exportName}`;
  if (cache.has(exportKey)) return cache.get(exportKey);
  const moduleKey = `module:${moduleName}`;
  if (!cache.has(moduleKey)) {
    cache.set(moduleKey, resolveModuleSymbol(context, program, moduleName));
  }
  const moduleSymbol = cache.get(moduleKey);
  if (moduleSymbol == null) {
    cache.set(exportKey, undefined);
    return undefined;
  }
  const checker = program.getTypeChecker();
  const exported = checker.tryGetMemberInModuleExports(
    exportName,
    moduleSymbol,
  );
  const resolved =
    exported == null ? undefined : resolveAlias(exported, checker);
  cache.set(exportKey, resolved);
  return resolved;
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
    getImportChain(resolved, sourceCode).definitions.some(
      (definition) => getRuntimeImportDeclaration(definition) != null,
    ) && isModuleExport(resolved, context, moduleExport)
  );
};
