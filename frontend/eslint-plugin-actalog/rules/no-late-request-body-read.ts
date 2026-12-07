import type { TSESLint, TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES } from "@typescript-eslint/utils";
import ts from "typescript";

import { defineRule } from "../define-rule.ts";
import type { RuleContext } from "../type-queries.ts";
import {
  constituentsOf,
  doesReferToModuleExport,
  getMemberName,
  getTypeServices,
  isInconclusiveType,
  isModuleExport,
} from "../type-queries.ts";
import {
  constValue,
  getConstDeclarator,
  getImportName,
  getRawPropertyName,
  getReferencedVariable,
  getRuntimeImportDeclaration,
  isTestFile,
} from "../utilities.ts";

const VITEST_VI = { moduleName: "vitest", exportName: "vi" };

type RecordKind =
  | "vitest"
  | "vi"
  | "factory"
  | "mock"
  | "record"
  | "calls"
  | "call"
  | "argument"
  | "request";

const BODY_METHODS = new Set([
  "json",
  "text",
  "formData",
  "arrayBuffer",
  "blob",
  "bytes",
  "clone",
]);
const INDEX_PATTERN = /^\d+$/v;
const MEMBER_KINDS: Partial<
  Record<RecordKind, Readonly<Record<string, RecordKind>>>
> = {
  vitest: { vi: "vi" },
  vi: { fn: "factory", spyOn: "factory", mocked: "factory" },
  mock: { mock: "record" },
  record: { calls: "calls", lastCall: "call" },
  call: { "0": "argument" },
  argument: { request: "request" },
};

const getMemberKind = (
  kind: RecordKind | null,
  property: string | null,
): RecordKind | null => {
  if (kind == null || property == null) return null;
  if (kind === "calls" && INDEX_PATTERN.test(property)) return "call";
  return MEMBER_KINDS[kind]?.[property] ?? null;
};

const getPropertyKey = (
  key: TSESTree.Node,
  isComputed: boolean,
): string | null =>
  key.type === AST_NODE_TYPES.Literal && typeof key.value === "number"
    ? String(key.value)
    : getRawPropertyName(key, isComputed);

const getPatternKind = (
  pattern: TSESTree.BindingName,
  target: TSESTree.Node,
  kind: RecordKind | null,
): RecordKind | null => {
  if (pattern === target) return kind;
  const { parent } = target;
  if (parent == null) return null;
  if (parent.type === AST_NODE_TYPES.AssignmentPattern) {
    return parent.left === target
      ? getPatternKind(pattern, parent, kind)
      : null;
  }
  if (parent.type === AST_NODE_TYPES.ArrayPattern) {
    const elements: ReadonlyArray<TSESTree.Node | null> = parent.elements;
    return getMemberKind(
      getPatternKind(pattern, parent, kind),
      String(elements.indexOf(target)),
    );
  }
  return parent.type === AST_NODE_TYPES.Property && parent.value === target
    ? getMemberKind(
        getPatternKind(pattern, parent.parent, kind),
        getPropertyKey(parent.key, parent.computed),
      )
    : null;
};

const getImportKind = (
  definition: TSESLint.Scope.Definition,
): RecordKind | null => {
  const name = getImportName(definition, "vitest");
  if (
    name === "*" &&
    definition.node.type === AST_NODE_TYPES.ImportNamespaceSpecifier
  ) {
    return "vitest";
  }
  return name === "vi" ? "vi" : null;
};

const isRuntimeNamespaceImport = (
  initializer: TSESTree.Expression,
  sourceCode: TSESLint.SourceCode,
): boolean => {
  const namespace = constValue(initializer, sourceCode);
  return (
    namespace.type === AST_NODE_TYPES.Identifier &&
    getReferencedVariable(namespace, sourceCode)?.defs.some(
      (definition) =>
        definition.node.type === AST_NODE_TYPES.ImportNamespaceSpecifier &&
        getRuntimeImportDeclaration(definition) != null,
    ) === true
  );
};

const getDirectBindingKey = (
  pattern: TSESTree.BindingName,
  binding: TSESTree.Node,
): TSESTree.Node | null => {
  const property = binding.parent;
  return pattern.type === AST_NODE_TYPES.ObjectPattern &&
    property?.type === AST_NODE_TYPES.Property &&
    property.value === binding &&
    property.parent === pattern &&
    !property.computed
    ? property.key
    : null;
};

const isDestructuredViExport = (
  declaration: TSESTree.VariableDeclarator,
  binding: TSESTree.Node,
  context: RuleContext,
): boolean => {
  const key = getDirectBindingKey(declaration.id, binding);
  return (
    key != null &&
    declaration.init != null &&
    isRuntimeNamespaceImport(declaration.init, context.sourceCode) &&
    isModuleExport(key, context, VITEST_VI)
  );
};

const getRecordReferenceKind = (
  node: Extract<TSESTree.Node, { type: "Identifier" }>,
  context: RuleContext,
  seen: Set<TSESLint.Scope.Variable>,
): RecordKind | null => {
  const variable = getReferencedVariable(node, context.sourceCode);
  if (variable == null || seen.has(variable)) return null;
  seen.add(variable);
  for (const definition of variable.defs) {
    const imported = getImportKind(definition);
    if (imported != null) return imported;
    const declaration = getConstDeclarator(definition);
    if (declaration?.init == null) continue;
    return isDestructuredViExport(declaration, definition.name, context)
      ? "vi"
      : getPatternKind(
          declaration.id,
          definition.name,
          getRecordKind(declaration.init, context, seen),
        );
  }
  return null;
};

const isRecordWrapper = (node: TSESTree.Node) =>
  node.type === AST_NODE_TYPES.ChainExpression ||
  node.type === AST_NODE_TYPES.TSAsExpression ||
  node.type === AST_NODE_TYPES.TSNonNullExpression ||
  node.type === AST_NODE_TYPES.TSSatisfiesExpression;

const isViExport = (node: TSESTree.Node, context: RuleContext): boolean =>
  (node.type === AST_NODE_TYPES.Identifier ||
    node.type === AST_NODE_TYPES.MemberExpression) &&
  doesReferToModuleExport(node, context, VITEST_VI);

const getCallRecordKind = (
  node: TSESTree.Node,
  context: RuleContext,
  seen: Set<TSESLint.Scope.Variable>,
): RecordKind | null => {
  const isCall = node.type === AST_NODE_TYPES.CallExpression;
  const member = isCall ? node.callee : node;
  if (member.type !== AST_NODE_TYPES.MemberExpression) {
    return isCall && getRecordKind(member, context, seen) === "factory"
      ? "mock"
      : null;
  }
  const kind = getRecordKind(member.object, context, seen);
  return getMemberResult(kind, member, isCall);
};

const getRecordKind = (
  node: TSESTree.Node,
  context: RuleContext,
  seen = new Set<TSESLint.Scope.Variable>(),
): RecordKind | null => {
  if (isRecordWrapper(node)) {
    return getRecordKind(node.expression, context, seen);
  }
  if (isViExport(node, context)) return "vi";
  if (node.type === AST_NODE_TYPES.Identifier) {
    return getRecordReferenceKind(node, context, seen);
  }
  return getCallRecordKind(node, context, seen);
};

const getMemberResult = (
  kind: RecordKind | null,
  member: TSESTree.MemberExpression,
  isCall: boolean,
): RecordKind | null => {
  const property = getPropertyKey(member.property, member.computed);
  if (isCall) return getMethodResult(kind, property);
  if (property == null && kind === "calls" && member.computed) return "call";
  return getMemberKind(kind, property);
};

const getMethodResult = (
  kind: RecordKind | null,
  property: string | null,
): RecordKind | null => {
  if (getMemberKind(kind, property) === "factory") return "mock";
  if (kind === "calls" && property === "at") return "call";
  return kind === "mock" && property?.startsWith("mock") === true
    ? "mock"
    : null;
};

const canBeRequest = (node: TSESTree.Node, context: RuleContext): boolean => {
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

export default defineRule({
  meta: {
    docs: {
      description:
        "Read request bodies inside handlers, not from later Vitest mock records.",
    },
    messages: {
      lateBodyRead:
        "`{{ bodyRead }}` reads a request body from a Vitest mock record. Ky can consume the body first. Read or clone it inside the MSW handler and store the value: `const bodies: unknown[] = []; const handler = vi.fn<HttpResponseResolver>(async ({ request }) => { bodies.push(await request.json()); return HttpResponse.json(response); });`. Import `vi` from `vitest` and `HttpResponseResolver` and `HttpResponse` from `msw`.",
    },
  },
  create(context) {
    if (!isTestFile(context.filename)) return {};
    return {
      CallExpression(node) {
        if (
          node.callee.type !== AST_NODE_TYPES.MemberExpression ||
          !BODY_METHODS.has(getMemberName(node.callee, context) ?? "")
        ) {
          return;
        }
        const kind = getRecordKind(node.callee.object, context);
        if (kind !== "request" && kind !== "argument") return;
        if (!canBeRequest(node.callee.object, context)) return;
        context.report({
          node,
          messageId: "lateBodyRead",
          data: { bodyRead: context.sourceCode.getText(node) },
        });
      },
    };
  },
});
