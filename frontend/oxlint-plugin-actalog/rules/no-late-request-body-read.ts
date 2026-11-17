import type { TSESTree } from "@typescript-eslint/utils";
import { AST_NODE_TYPES, TSESLint } from "@typescript-eslint/utils";

import { defineRule } from "../define-rule.ts";
import { matchAssignableToGlobalType } from "../type-queries.ts";
import {
  getConstInitializedDeclarator,
  getImportName,
  getReferencedVariable,
  getStaticPropertyName,
  isTestFile,
} from "../utilities.ts";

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
): string | null => {
  if (!isComputed && key.type === AST_NODE_TYPES.Identifier) return key.name;
  if (
    key.type === AST_NODE_TYPES.Literal &&
    (typeof key.value === "string" || typeof key.value === "number")
  ) {
    return String(key.value);
  }
  return null;
};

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
  if (parent.type !== AST_NODE_TYPES.Property || parent.value !== target) {
    return null;
  }
  return getMemberKind(
    getPatternKind(pattern, parent.parent, kind),
    getPropertyKey(parent.key, parent.computed),
  );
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

const getRecordReferenceKind = (
  node: Extract<TSESTree.Node, { type: "Identifier" }>,
  sourceCode: TSESLint.SourceCode,
  seen: Set<TSESLint.Scope.Variable>,
): RecordKind | null => {
  const variable = getReferencedVariable(node, sourceCode);
  if (variable == null || seen.has(variable)) return null;
  seen.add(variable);
  for (const definition of variable.defs) {
    const imported = getImportKind(definition);
    if (imported != null) return imported;
    const declaration = getConstInitializedDeclarator(definition);
    if (
      declaration == null ||
      definition.type !== TSESLint.Scope.DefinitionType.Variable
    ) {
      continue;
    }
    return getPatternKind(
      declaration.node.id,
      definition.name,
      getRecordKind(declaration.initializer, sourceCode, seen),
    );
  }
  return null;
};

const getCallKind = (
  node: TSESTree.CallExpression,
  sourceCode: TSESLint.SourceCode,
  seen: Set<TSESLint.Scope.Variable>,
): RecordKind | null => {
  if (getRecordKind(node.callee, sourceCode, new Set(seen)) === "factory") {
    return "mock";
  }
  if (node.callee.type !== AST_NODE_TYPES.MemberExpression) return null;
  const kind = getRecordKind(node.callee.object, sourceCode, seen);
  const method = getStaticPropertyName(node.callee);
  if (kind === "calls" && method === "at") return "call";
  return kind === "mock" && method?.startsWith("mock") === true ? "mock" : null;
};

const getRecordMemberKind = (
  node: TSESTree.MemberExpression,
  sourceCode: TSESLint.SourceCode,
  seen: Set<TSESLint.Scope.Variable>,
): RecordKind | null => {
  const kind = getRecordKind(node.object, sourceCode, seen);
  const property = getPropertyKey(node.property, node.computed);
  if (property == null && kind === "calls" && node.computed) return "call";
  return getMemberKind(kind, property);
};

const isRecordWrapper = (node: TSESTree.Node) =>
  node.type === AST_NODE_TYPES.ChainExpression ||
  node.type === AST_NODE_TYPES.TSAsExpression ||
  node.type === AST_NODE_TYPES.TSNonNullExpression ||
  node.type === AST_NODE_TYPES.TSSatisfiesExpression;

const getRecordKind = (
  node: TSESTree.Node,
  sourceCode: TSESLint.SourceCode,
  seen = new Set<TSESLint.Scope.Variable>(),
): RecordKind | null => {
  if (isRecordWrapper(node)) {
    return getRecordKind(node.expression, sourceCode, seen);
  }
  if (node.type === AST_NODE_TYPES.MemberExpression) {
    return getRecordMemberKind(node, sourceCode, seen);
  }
  if (node.type === AST_NODE_TYPES.CallExpression) {
    return getCallKind(node, sourceCode, seen);
  }
  if (node.type !== AST_NODE_TYPES.Identifier) return null;
  return getRecordReferenceKind(node, sourceCode, seen);
};

export default defineRule({
  meta: {
    type: "problem",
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
          !BODY_METHODS.has(getStaticPropertyName(node.callee) ?? "")
        ) {
          return;
        }
        const kind = getRecordKind(node.callee.object, context.sourceCode);
        if (kind !== "request" && kind !== "argument") return;
        if (
          matchAssignableToGlobalType(
            node.callee.object,
            context,
            "Request",
          ) === "no-match"
        ) {
          return;
        }
        context.report({
          node,
          messageId: "lateBodyRead",
          data: { bodyRead: context.sourceCode.getText(node) },
        });
      },
    };
  },
});
