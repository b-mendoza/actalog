import path from "node:path";

import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

import { PLUGIN_NAMES } from "./constants.ts";

const CONFIG_LOAD_TIMEOUT_MS = 30_000;
const RULE_IDS = {
  RestrictedImports: "no-restricted-imports",
  RestrictedGlobals: "no-restricted-globals",
  RestrictedSyntax: "no-restricted-syntax",
  TestTypeAssertionImport: `${PLUGIN_NAMES.Actalog}/no-test-type-assertion-import`,
  ServerTryCatch: `${PLUGIN_NAMES.Actalog}/no-server-try-catch`,
  TestInstanceofAssertion: `${PLUGIN_NAMES.Actalog}/no-test-instanceof-assertion`,
  RuleContract: `${PLUGIN_NAMES.Actalog}/require-rule-contract`,
  E2ENetworkMock: `${PLUGIN_NAMES.Actalog}/no-e2e-network-mock`,
  PlaywrightWebServer: `${PLUGIN_NAMES.Actalog}/no-playwright-web-server`,
  ServerModuleState: `${PLUGIN_NAMES.Actalog}/no-server-module-state`,
  TestObjectType: `${PLUGIN_NAMES.Actalog}/no-test-object-type`,
  ModuleFileName: `${PLUGIN_NAMES.Actalog}/require-module-file-name`,
  ModuleJSX: `${PLUGIN_NAMES.Actalog}/require-module-jsx`,
  FilenameCase: `${PLUGIN_NAMES.Unicorn}/filename-case`,
};
const POLICY_RULE_IDS = new Set(Object.values(RULE_IDS));
const compareRuleIds = (left: string | null, right: string | null) =>
  (left ?? "").localeCompare(right ?? "");

describe("effective ESLint policy", () => {
  type Probe = readonly [
    filePath: string,
    code: string,
    ruleIds: readonly string[],
  ];

  const linter = new ESLint({
    cwd: path.join(import.meta.dirname, ".."),
    overrideConfigFile: path.join(
      import.meta.dirname,
      "..",
      "eslint.config.ts",
    ),
    // Virtual probe paths are not in a TypeScript project.
    overrideConfig: {
      languageOptions: { parserOptions: { projectService: false } },
    },
    ruleFilter: ({ ruleId }) => POLICY_RULE_IDS.has(ruleId),
  });

  beforeAll(async () => {
    await linter.calculateConfigForFile("eslint.config.ts");
  }, CONFIG_LOAD_TIMEOUT_MS);

  it.each([
    ".output/server/index.mjs",
    ".vercel/output/index.mjs",
    "coverage/index.ts",
    "playwright-report/index.js",
    "test-results/result.js",
    "eslint-plugin-actalog/fixtures/no-server-try-catch/rejected.ts",
    "src/routeTree.gen.ts",
  ])("ignores %s through ESLint global ignores", async (filePath) => {
    expect(await linter.isPathIgnored(filePath)).toBe(true);
  });

  it.each<Probe>([
    // Global import restrictions also apply outside src.
    [
      "eslint-config/constants.ts",
      'import { useQuery } from "@tanstack/react-query";',
      [RULE_IDS.RestrictedImports],
    ],
    [
      "eslint-config/constants.ts",
      'import { useQueries } from "@tanstack/react-query";',
      [RULE_IDS.RestrictedImports],
    ],
    [
      "eslint-config/constants.ts",
      'import { useInfiniteQuery } from "@tanstack/react-query";',
      [RULE_IDS.RestrictedImports],
    ],
    [
      "eslint-config/constants.ts",
      'import * as z from "zod/v4";',
      [RULE_IDS.RestrictedImports],
    ],
    [
      "eslint-config/constants.ts",
      'import { ResultAsync } from "neverthrow";',
      [RULE_IDS.RestrictedImports],
    ],

    [
      "src/policy.mod.ts",
      'import "./other.mod";',
      [RULE_IDS.RestrictedImports],
    ],

    // Server imports permit neverthrow, but server tests use the source policy.
    [
      "src/policy.mod.server.test.ts",
      'import "./other.mod";',
      [RULE_IDS.RestrictedImports],
    ],
    [
      "src/policy.mod.server.test.ts",
      'import { ResultAsync } from "neverthrow";',
      [RULE_IDS.RestrictedImports],
    ],
    [
      "src/policy.mod.server.test.ts",
      'import type { useQueries } from "@tanstack/react-query";',
      [],
    ],
    ["src/policy.mod.server.test.ts", 'import * as z from "zod";', []],
    [
      "src/policy.mod.server.ts",
      'import "../other.mod";',
      [RULE_IDS.RestrictedImports],
    ],
    [
      "src/policy.mod.server.ts",
      'import { useQueries } from "@tanstack/react-query";',
      [RULE_IDS.RestrictedImports],
    ],
    [
      "src/policy.mod.server.ts",
      'import { ResultAsync } from "neverthrow";',
      [],
    ],

    // Route context imports are runtime-only restrictions, including in server code.
    [
      "src/routes/index.tsx",
      'import { useQueryClient } from "@tanstack/react-query";',
      [RULE_IDS.RestrictedImports],
    ],
    [
      "src/routes/index.tsx",
      'import type { useQueryClient } from "@tanstack/react-query";',
      [],
    ],
    [
      "src/routes/index.tsx",
      'import { trpcContext } from "#/shared/libs/trpc/client/client-runtime.mod";',
      [RULE_IDS.RestrictedImports],
    ],
    [
      "src/routes/index.tsx",
      'import type { trpcContext } from "#/shared/libs/trpc/client/client-runtime.mod";',
      [],
    ],
    [
      "src/routes/index.tsx",
      'import * as z from "zod/v4";',
      [RULE_IDS.RestrictedImports],
    ],
    [
      "src/routes/index.tsx",
      'import { ResultAsync } from "neverthrow";',
      [RULE_IDS.RestrictedImports],
    ],
    [
      "src/routes/policy.server.ts",
      'import { trpcContext } from "#/shared/libs/trpc/client/client-runtime.mod";',
      [RULE_IDS.RestrictedImports],
    ],
    [
      "src/routes/policy.server.ts",
      'import { useQueryClient } from "@tanstack/react-query";',
      [RULE_IDS.RestrictedImports],
    ],
    [
      "src/routes/policy.server.ts",
      'import { useQuery } from "@tanstack/react-query";',
      [RULE_IDS.RestrictedImports],
    ],
    [
      "src/routes/policy.server.ts",
      'import "./other.mod";',
      [RULE_IDS.RestrictedImports],
    ],
    [
      "src/routes/policy.server.ts",
      'import { ResultAsync } from "neverthrow";',
      [],
    ],
    [
      "src/routes/-root.test.tsx",
      'import { useQueryClient } from "@tanstack/react-query";',
      [],
    ],
    [
      "src/routes/-root.test.tsx",
      'import { trpcContext } from "#/shared/libs/trpc/client/client-runtime.mod";',
      [],
    ],
    [
      "src/routes/-root.test.tsx",
      'import { ResultAsync } from "neverthrow";',
      [RULE_IDS.RestrictedImports],
    ],

    // Clean scripts must run without installed dependencies.
    [
      "scripts/check.ts",
      'import { useInfiniteQuery } from "@tanstack/react-query";',
      [RULE_IDS.RestrictedImports],
    ],
    ["scripts/check.ts", 'import { ResultAsync } from "neverthrow";', []],
    [
      "scripts/check.test.ts",
      'import { ResultAsync } from "neverthrow";',
      [RULE_IDS.RestrictedImports],
    ],
    [
      "scripts/hard-clean.ts",
      'import { rm } from "fs/promises";',
      [RULE_IDS.RestrictedImports],
    ],
    ["scripts/hard-clean.ts", 'import { rm } from "node:fs/promises";', []],
    ["scripts/hard-clean.ts", 'import "vite";', [RULE_IDS.RestrictedImports]],
    [
      "scripts/soft-clean.ts",
      'import path from "path";',
      [RULE_IDS.RestrictedImports],
    ],
    ["scripts/soft-clean.ts", 'import path from "node:path";', []],

    // End-to-end tests use real network responses.
    [
      "e2e/home.test.ts",
      'import { http } from "msw";',
      [RULE_IDS.RestrictedImports],
    ],
    [
      "e2e/home.test.ts",
      'import { setupServer } from "msw/node";',
      [RULE_IDS.RestrictedImports],
    ],
    [
      "e2e/home.test.ts",
      'import { useQueries } from "@tanstack/react-query";',
      [RULE_IDS.RestrictedImports],
    ],
    [
      "e2e/policy.test.ts",
      'page.route("/api", handler);',
      [RULE_IDS.E2ENetworkMock],
    ],
    ["e2e/policy.test.ts", "interface Body {}", [RULE_IDS.TestObjectType]],
    [
      "playwright.config.ts",
      "export default { webServer: {} };",
      [RULE_IDS.PlaywrightWebServer],
    ],
    [
      "e2e/playwright.config.ts",
      "export default { webServer: {} };",
      [RULE_IDS.PlaywrightWebServer],
    ],

    // Tests use runtime assertions and production types.
    ["src/policy.mod.ts", 'import { expectTypeOf } from "vitest";', []],
    ["src/policy.mod.ts", 'expectTypeOf("value");', []],
    [
      "scripts/policy.test.ts",
      'import { expectTypeOf } from "vitest";',
      [RULE_IDS.TestTypeAssertionImport],
    ],
    [
      "scripts/policy.test.ts",
      'expectTypeOf("value");',
      [RULE_IDS.RestrictedGlobals],
    ],
    [
      "src/routes/-policy.test.tsx",
      'import { expectTypeOf } from "vitest";',
      [RULE_IDS.TestTypeAssertionImport],
    ],
    [
      "scripts/policy.test.mts",
      'import { expectTypeOf } from "vitest";',
      [RULE_IDS.TestTypeAssertionImport],
    ],
    [
      "scripts/policy.test.mts",
      'expectTypeOf("value");',
      [RULE_IDS.RestrictedGlobals],
    ],
    [
      "src/policy.test.mts",
      "interface Body {}",
      [RULE_IDS.ModuleFileName, RULE_IDS.TestObjectType],
    ],
    [
      "src/shared/middlewares/state.mod.test.ts",
      "expect(value instanceof Error);",
      [RULE_IDS.TestInstanceofAssertion],
    ],
    [
      "src/policy.mod.test.tsx",
      "expect(value instanceof Error);",
      [RULE_IDS.TestInstanceofAssertion],
    ],
    [
      "eslint-config/policy.test.ts",
      "expect(value instanceof Error);",
      [RULE_IDS.TestInstanceofAssertion],
    ],
    [
      "eslint-plugin-actalog/policy.test.ts",
      "expect(value instanceof Error);",
      [RULE_IDS.TestInstanceofAssertion],
    ],
    [
      "eslint-plugin-actalog/rules/policy.test.ts",
      "export default {};",
      [RULE_IDS.RuleContract],
    ],

    // Global syntax selectors and their boundaries.
    [
      "eslint-config/constants.ts",
      "class Service {}",
      [RULE_IDS.RestrictedSyntax],
    ],
    [
      "src/policy.mod.ts",
      "class ServiceError extends Error {}",
      [RULE_IDS.RestrictedSyntax],
    ],
    [
      "src/policy.mod.ts",
      "const Service = class {};",
      [RULE_IDS.RestrictedSyntax],
    ],
    [
      "src/policy.mod.ts",
      "const createService = () => ({ run: () => true });",
      [],
    ],
    ["src/policy.mod.ts", "new Error();", []],
    ["src/policy.mod.ts", "function useWindowResize() {}", []],
    ["src/policy.mod.ts", "function useMountain() {}", []],
    ["src/policy.mod.ts", 'const useMount = "event";', []],
    [
      "src/policy.mod.ts",
      "function useMount() {}",
      [RULE_IDS.RestrictedSyntax],
    ],
    [
      "src/policy.mod.ts",
      "const useOnce = () => {};",
      [RULE_IDS.RestrictedSyntax],
    ],
    [
      "src/policy.mod.ts",
      "const useInit = function () {};",
      [RULE_IDS.RestrictedSyntax],
    ],
    [
      "src/policy.mod.ts",
      "const useMountUploader = () => {};",
      [RULE_IDS.RestrictedSyntax],
    ],
    [
      "src/policy.mod.ts",
      'import { useSuspenseQuery } from "@tanstack/react-query";',
      [],
    ],
    ["src/policy.mod.ts", 'import("zod");', []],
    [
      "src/policy.mod.ts",
      'import("@tanstack/react-query");',
      [RULE_IDS.RestrictedSyntax],
    ],
    ["src/policy.mod.ts", "run();", []],
    ["src/policy.mod.ts", "[1].map((value) => value);", []],
    ["src/policy.mod.ts", "(function () {})();", [RULE_IDS.RestrictedSyntax]],
    ["src/policy.mod.ts", "(() => {})();", [RULE_IDS.RestrictedSyntax]],

    // Module names and JSX are enforced only in their configured scopes.
    ["src/plain-folder/plain-test.mod.server.test.ts", "export {};", []],
    ["src/router.tsx", "export {};", []],
    ["src/start.ts", "export {};", []],
    ["src/tests/setup-test-environment.ts", "export {};", []],
    ["src/empty.mod.tsx", "export {};", [RULE_IDS.ModuleJSX]],
    [
      "src/d-test.mod.test.server.ts",
      "let value = 0;",
      [RULE_IDS.ModuleFileName],
    ],
    ["src/nested/router.tsx", "export {};", [RULE_IDS.ModuleFileName]],
    ["src/tests/utils/helper.ts", "export {};", [RULE_IDS.ModuleFileName]],
    [
      "src/shared/database/store.server.test.ts",
      "export {};",
      [RULE_IDS.ModuleFileName],
    ],
    ["src/policy.mod.test.tsx", "export {};", []],
    ["src/policy.cts", "export {};", [RULE_IDS.ModuleFileName]],
    ["src/policy.js", "export {};", []],
    [
      "src/shared/libs/BadFolder/nested/good-file.mod.ts",
      "export {};",
      [RULE_IDS.FilenameCase],
    ],
    [
      "eslint-config/BadFolder/good-file.ts",
      "export {};",
      [RULE_IDS.FilenameCase],
    ],
    ["src/routes/BadFolder/index.mod.tsx", "export {};", []],
    ["src/routes/BadFolder/index.tsx", "export {};", []],

    // The state policy covers specific server entry points, not every .server.ts file.
    [
      "src/state.mod.server.tsx",
      "let value = 0;",
      [RULE_IDS.ModuleFileName, RULE_IDS.ServerModuleState],
    ],
    [
      "src/shared/database/store.server.ts",
      "let value = 0;",
      [RULE_IDS.ModuleFileName, RULE_IDS.ServerModuleState],
    ],
    [
      "src/shared/middlewares/state.mod.ts",
      "let value = 0;",
      [RULE_IDS.ServerModuleState],
    ],
    [
      "src/shared/middlewares/state.mod.test.ts",
      "let value = 0;",
      [RULE_IDS.ServerModuleState],
    ],
    ["src/routes/api/state.ts", "let value = 0;", [RULE_IDS.ServerModuleState]],
    ["src/store.server.ts", "let value = 0;", [RULE_IDS.ModuleFileName]],
    ["src/policy.mod.server.ts", "try {} catch {}", [RULE_IDS.ServerTryCatch]],
  ])("%s: %s", async (filePath, code, ruleIds) => {
    const [result] = await linter.lintText(code, {
      filePath,
      warnIgnored: false,
    });
    expect.assert(result != null);
    expect(
      result.messages.map(({ ruleId }) => ruleId).toSorted(compareRuleIds),
    ).toEqual(ruleIds.toSorted(compareRuleIds));
  });
});
