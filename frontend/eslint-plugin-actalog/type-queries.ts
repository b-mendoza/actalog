import type { TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";
import ts from "typescript";

import type { RuleContext } from "./module-symbols.ts";
import {
  getExportSymbol,
  getMemberName,
  getTypeServices,
} from "./module-symbols.ts";
import { unwrapExpression } from "./utilities.ts";

type ModuleExports = Readonly<{
  moduleName: string;
  exportNames: readonly string[];
}>;

// Returns the declarations of the exports and their target member after
// re-exports, or `undefined` when one export does not resolve.
const getExportDeclarations = (
  context: RuleContext,
  program: ts.Program,
  { moduleName, exportNames, memberName }: TypeMemberTarget,
): ReadonlySet<ts.Node> | undefined => {
  const checker = program.getTypeChecker();
  const declarations = exportNames.map((exportName) => {
    const symbol = getExportSymbol(context, program, {
      moduleName,
      exportName,
    });
    if (symbol == null) return [];
    const member = checker
      .getDeclaredTypeOfSymbol(symbol)
      .getProperty(memberName);
    return [...(symbol.declarations ?? []), ...(member?.declarations ?? [])];
  });
  return declarations.some((group) => group.length === 0)
    ? undefined
    : new Set(declarations.flat());
};

const IGNORED_TYPE_FLAGS = ts.TypeFlags.Null | ts.TypeFlags.Undefined;
// The checker gives an error type the `any` flag. An instantiable type stays
// after the constraint step only when it has no constraint.
const INCONCLUSIVE_TYPE_FLAGS =
  ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.Instantiable;

const constituentsOf = (type: ts.Type) => {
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
    memberName,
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

export const canBeRequest = (
  node: TSESTree.Node,
  context: RuleContext,
): boolean => {
  const services = getTypeServices(context);
  if (services == null) return true;
  const checker = services.program.getTypeChecker();
  const symbol = checker.resolveName(
    "Request",
    undefined,
    ts.SymbolFlags.Type,
    false,
  );
  if (symbol == null) return true;
  const target = checker.getDeclaredTypeOfSymbol(symbol);
  return constituentsOf(services.getTypeAtLocation(node)).some(
    (part) =>
      isInconclusiveType(part) || checker.isTypeAssignableTo(part, target),
  );
};

export const getPlaywrightMethod = (
  node: TSESTree.CallExpression,
  context: RuleContext,
  target: Readonly<{
    methods: ReadonlySet<string>;
    exportNames: readonly string[];
  }>,
): string | null => {
  const callee = unwrapExpression(node.callee);
  if (callee.type !== AST_NODE_TYPES.MemberExpression) return null;
  const method = getMemberName(callee, context);
  if (method == null || !target.methods.has(method)) return null;
  return matchTypeMemberFromModule(callee.object, context, {
    moduleName: "@playwright/test",
    exportNames: target.exportNames,
    memberName: method,
  }) === "no-match"
    ? null
    : method;
};
