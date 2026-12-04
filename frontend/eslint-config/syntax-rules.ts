import type { Linter } from "eslint";

import { SEVERITY_LEVELS, testFiles } from "./constants.ts";

const lifecycleHookNamePattern =
  "^use(Mount|OnMount|Unmount|OnUnmount|DidMount|WillUnmount|EffectOnce|Once|Init|Initialize|FirstRender)([A-Z0-9_]|$)";

// Use the cooked value to include escaped characters in templates.
// esquery uses / to delimit regexes, so the patterns encode path slashes as \x2f.
const dynamicImportSelector = (pattern: string) =>
  `ImportExpression[source.value=/${pattern}/], ImportExpression[source.type='TemplateLiteral'][source.expressions.length=0][source.quasis.0.value.cooked=/${pattern}/]`;

const restrictedSyntax = [
  {
    selector: "ClassDeclaration, ClassExpression",
    message:
      "This declaration uses class syntax. Replace it with plain functions and objects. Use a factory function such as `const createService = () => ({ run: () => true })` when code must create an object. Plain functions and objects keep dependencies and mutable state explicit. The rule has no class exceptions, including classes that extend `Error`.",
  },
  {
    selector: `FunctionDeclaration[id.name=/${lifecycleHookNamePattern}/], VariableDeclarator[id.type='Identifier'][id.name=/${lifecycleHookNamePattern}/][init.type=/^(ArrowFunctionExpression|FunctionExpression)$/]`,
    message:
      "This hook name describes mount timing instead of synchronized work. Name the hook for the external system it keeps in sync, for example `useWindowResize`.",
  },
  {
    selector: dynamicImportSelector(
      String.raw`^@tanstack\x2freact-query(?:\x2f|$)`,
    ),
    message:
      "Import @tanstack/react-query statically with named imports. A dynamic import exposes useQuery and hides it from the import restriction.",
  },
  {
    selector: dynamicImportSelector(String.raw`^zod\x2f`),
    message: "Import Zod from the zod package root, not from a subpath.",
  },
  {
    selector: dynamicImportSelector(String.raw`^neverthrow(?:\x2f|$)`),
    message:
      "Import neverthrow statically in a non-test server module or script. Use async/await in other files.",
  },
  {
    selector:
      "CallExpression[callee.type=/^(FunctionExpression|ArrowFunctionExpression)$/]",
    message:
      "An immediately invoked function hides a one-off operation behind an anonymous call. Declare a named function, then call that name. Keep anonymous callbacks inline only when you pass or store them.",
  },
];

interface SyntaxRestriction {
  selector: string;
  message: string;
}
interface ScopedSyntaxPolicy {
  files: string[];
  ignores?: string[];
  restrictions: SyntaxRestriction[];
}

const scopedSyntaxPolicies: ScopedSyntaxPolicy[] = [
  {
    files: ["**/playwright.config.ts"],
    restrictions: [
      {
        selector:
          "Property:matches([key.name='webServer'], [key.value='webServer'])",
        message:
          "A webServer property makes Playwright start services. Remove webServer from defineConfig and start the frontend and backend before running the suite.",
      },
    ],
  },
  {
    files: [
      "src/**/*.mod.server.{ts,tsx}",
      "src/shared/database/**/*.server.{ts,tsx}",
      "src/routes/api/**/*.{ts,tsx}",
      "src/shared/middlewares/**/*.{ts,tsx}",
    ],
    restrictions: [
      {
        selector:
          "Program > VariableDeclaration[kind=/^(let|var)$/], Program > ExportNamedDeclaration > VariableDeclaration[kind=/^(let|var)$/]",
        message:
          "Concurrent server requests share this module-scope let or var state. Move request-local mutation into request scope. Put request dependencies in `appBindingsMiddleware` and read them with `getAppBindings()`. Use `const` only when no request changes the value or its contents. Do not move the mutation into a module-scope object or array.",
      },
    ],
  },
  {
    files: ["src/**/*.server.ts"],
    restrictions: [
      {
        selector: 'TryStatement[handler.type="CatchClause"]',
        message:
          "A server catch clause can treat programming errors as dependency failures. Await ResultAsync.fromPromise for the dependency call, check result.isErr(), then throw result.error at the tRPC boundary. Use try/finally without catch for cleanup.",
      },
    ],
  },
  {
    files: testFiles,
    restrictions: [
      {
        selector:
          "TSTypeAliasDeclaration[typeAnnotation.type='TSTypeLiteral'], TSInterfaceDeclaration",
        message:
          "This declaration defines a test-local object type. Export a schema-derived type beside its schema, such as `export type X = z.output<typeof xSchema>`, and import it into this test. Do not keep a parallel test-only object type.",
      },
    ],
  },
  {
    files: ["src/**/*.{ts,tsx,mts,cts}"],
    ignores: [
      "src/routes/**",
      "src/router.tsx",
      "src/start.ts",
      "src/routeTree.gen.ts",
      "src/tests/setup-test-environment.ts",
      "src/**/*.mod.ts",
      "src/**/*.mod.tsx",
      "src/**/*.mod.server.ts",
      "src/**/*.mod.test.ts",
      "src/**/*.mod.test.tsx",
      "src/**/*.mod.server.test.ts",
    ],
    restrictions: [
      {
        selector: "Program",
        message:
          "This source file does not use a module file name. Rename it to use .mod.ts, .mod.tsx, .mod.server.ts, .mod.test.ts, .mod.test.tsx, or .mod.server.test.ts and update its imports.",
      },
    ],
  },
  {
    files: ["eslint-plugin-actalog/rules/*.ts"],
    restrictions: [
      {
        selector:
          "CallExpression[callee.object.name='context']:matches([callee.property.name='report'], [callee.property.value='report']) > ObjectExpression > Property:matches([key.name='message'], [key.value='message'])",
        message:
          "context.report uses inline message text instead of a shared template. Add the template to meta.messages, then report with messageId and data so diagnostics stay consistent.",
      },
      {
        selector:
          "ExportDefaultDeclaration:not([declaration.type='CallExpression'][declaration.callee.name='defineRule'])",
        message:
          "This default export does not show the defineRule call that checks the rule contract. Use export default defineRule({ meta, create }) so the export states that contract.",
      },
    ],
  },
];

interface SyntaxCombination {
  files: string[][];
  ignores: string[];
  restrictions: SyntaxRestriction[];
}

// Flat config replaces rule options. Each intersection comes after its subsets,
// so the last matching block contains every restriction that applies to the file.
const combinations: SyntaxCombination[] = [
  { files: [[]], ignores: [], restrictions: [] },
];
for (const { files, ignores = [], restrictions } of scopedSyntaxPolicies) {
  combinations.push(
    ...combinations.map((previous) => ({
      files: previous.files.flatMap((patterns) =>
        files.map((file) => [...patterns, file]),
      ),
      ignores: [...previous.ignores, ...ignores],
      restrictions: [...previous.restrictions, ...restrictions],
    })),
  );
}

export const scopedSyntaxRules = combinations.slice(1).map(
  ({ files, ignores, restrictions }) =>
    ({
      files,
      ignores,
      rules: {
        "no-restricted-syntax": [
          SEVERITY_LEVELS.Error,
          ...restrictedSyntax,
          ...restrictions,
        ],
      },
    }) satisfies Linter.Config,
);

export const syntaxRules = {
  "no-restricted-syntax": [SEVERITY_LEVELS.Error, ...restrictedSyntax],
  "object-shorthand": SEVERITY_LEVELS.Error,
  // Unused catch bindings conflict with optional catch binding guidance.
  "preserve-caught-error": [
    SEVERITY_LEVELS.Error,
    { requireCatchParameter: false },
  ],
} satisfies Linter.RulesRecord;
