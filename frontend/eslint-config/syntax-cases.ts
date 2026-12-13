import type { Linter } from "eslint";

export const RESTRICTED_SYNTAX_RULE = "no-restricted-syntax";

export const scopedRules = {
  playwrightWebServer: "actalog/no-playwright-web-server",
  moduleFileName: "actalog/require-module-file-name",
  serverModuleState: "actalog/no-server-module-state",
  serverTryCatch: "actalog/no-server-try-catch",
  testObjectType: "actalog/no-test-object-type",
  ruleContract: "actalog/require-rule-contract",
};

export const RULE_IDS = {
  RestrictedSyntax: RESTRICTED_SYNTAX_RULE,
  ModuleFileName: scopedRules.moduleFileName,
  PlaywrightWebServer: scopedRules.playwrightWebServer,
  RuleContract: scopedRules.ruleContract,
  ServerModuleState: scopedRules.serverModuleState,
  ServerTryCatch: scopedRules.serverTryCatch,
  TestObjectType: scopedRules.testObjectType,
  TestInstanceofAssertion: "actalog/no-test-instanceof-assertion",
  E2ENetworkMock: "actalog/no-e2e-network-mock",
  FilenameCase: "unicorn/filename-case",
  PreferStringRaw: "unicorn/prefer-string-raw",
  ControlRegex: "sonarjs/no-control-regex",
  Fallthrough: "sonarjs/no-fallthrough",
};

type ExpectedDiagnostic =
  | string
  | Pick<Linter.LintMessage, "ruleId" | "message">;

export type SyntaxCase = [
  name: string,
  filePath: string,
  diagnostics: readonly ExpectedDiagnostic[],
  code?: string,
];

const classDiagnostic = {
  ruleId: RULE_IDS.RestrictedSyntax,
  message:
    "This declaration uses class syntax. Replace it with plain functions and objects. Use a factory function such as `const createService = () => ({ run: () => true })` when code must create an object. Plain functions and objects keep dependencies and mutable state explicit. The rule has no class exceptions, including classes that extend `Error`.",
};
const lifecycleHookDiagnostic = {
  ruleId: RULE_IDS.RestrictedSyntax,
  message:
    "This hook name describes mount timing instead of synchronized work. Name the hook for the external system it keeps in sync, for example `useWindowResize`.",
};
const queryImportDiagnostic = {
  ruleId: RULE_IDS.RestrictedSyntax,
  message:
    "Import @tanstack/react-query statically with named imports. A dynamic import exposes useQuery and hides it from the import restriction.",
};
const iifeDiagnostic = {
  ruleId: RULE_IDS.RestrictedSyntax,
  message:
    "An immediately invoked function hides a one-off operation behind an anonymous call. Declare a named function, then call that name. Keep anonymous callbacks inline only when you pass or store them.",
};
const restrictedImportSources = [
  "import(`@tanstack/react-query`)",
  'import("@tanstack/react-query/build/x")',
  'import("zod/v4")',
  'import("neverthrow/dist/x")',
];

export const globalSyntaxCases: readonly SyntaxCase[] = [
  [
    "allows factories and Error instances",
    "src/policy.mod.ts",
    [],
    "export const createService = () => ({ run: () => true });\nexport const createServiceError = (message: string, cause: unknown) => new Error(message, { cause });",
  ],
  [
    "rejects classes",
    "src/policy.mod.ts",
    [classDiagnostic, classDiagnostic, classDiagnostic],
    "export class Service {}\nexport const ServiceExpression = class {};\nexport class ServiceError extends Error {}",
  ],
  [
    "allows work-specific hooks",
    "src/policy.mod.ts",
    [],
    'export function useWindowResize() {}\nexport function useMountain() {}\nexport const useMountedState = () => {};\nexport const useOnceMore = 1;\nexport const useMount = "event";',
  ],
  [
    "rejects lifecycle hook names",
    "src/policy.mod.ts",
    [
      lifecycleHookDiagnostic,
      lifecycleHookDiagnostic,
      lifecycleHookDiagnostic,
      lifecycleHookDiagnostic,
    ],
    "export function useMount() {}\nexport const useOnce = () => {};\nexport const useInit = function () {};\nexport const useMountUploader = () => {};",
  ],
  [
    "allows static Query and other dynamic imports",
    "src/policy.mod.ts",
    [],
    `import { useSuspenseQuery } from "@tanstack/react-query";
export const loadZod = () => import("zod");
export const loadLocal = () => import("./x");
export const loadComputed = (name: string) => import(\`@tanstack/react-query/\${name}\`);`,
  ],
  [
    "rejects dynamic Query imports",
    "src/policy.mod.ts",
    [queryImportDiagnostic],
    'export const loadQuery = () => import("@tanstack/react-query");',
  ],
  [
    "allows named calls and inline callbacks",
    "src/policy.mod.ts",
    [],
    "const run = () => [1].map((value) => value);\nrun();",
  ],
  [
    "rejects IIFEs",
    "src/policy.mod.ts",
    [iifeDiagnostic, iifeDiagnostic],
    "(function () {})();\n(() => {})();",
  ],
  ...restrictedImportSources.map((code): SyntaxCase => [
    `rejects a restricted source in ${code}`,
    "src/policy.mod.ts",
    [RULE_IDS.RestrictedSyntax],
    code,
  ]),
];

export const globalRuleCases: readonly SyntaxCase[] = [
  [
    "rejects a String.raw tag on plain text",
    "src/policy.mod.ts",
    [RULE_IDS.PreferStringRaw],
    "export const GREETING = String.raw`hello`;",
  ],
  [
    "rejects a control character in a constant regex pattern",
    "src/policy.mod.ts",
    [RULE_IDS.ControlRegex],
    'const PATTERN = "\\x1f"; export const matcher = new RegExp(PATTERN, "u");',
  ],
  [
    "rejects fallthrough marked only inside a case block",
    "src/policy.mod.ts",
    [RULE_IDS.Fallthrough],
    "switch (value) { case 1: { doWork(); /* falls through */ } case 2: break; }",
  ],
];
