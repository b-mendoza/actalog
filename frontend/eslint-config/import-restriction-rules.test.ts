import path from "node:path";

import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

const CONFIG_LOAD_TIMEOUT_MS = 30_000;

describe("effective import restrictions after the Oxlint bridge", () => {
  const linter = new ESLint({
    cwd: path.join(import.meta.dirname, ".."),
    overrideConfigFile: path.join(
      import.meta.dirname,
      "..",
      "eslint.config.ts",
    ),
    // Import restrictions need syntax only. Virtual test paths need no TS project.
    overrideConfig: {
      languageOptions: { parserOptions: { projectService: false } },
    },
    ruleFilter: ({ ruleId }) =>
      ["no-restricted-imports", "no-restricted-globals"].includes(ruleId),
  });

  // Allow time for the cold load of eslint.config.ts and its plugins.
  beforeAll(async () => {
    await linter.calculateConfigForFile("eslint.config.ts");
  }, CONFIG_LOAD_TIMEOUT_MS);

  it.each([
    ["eslint.config.ts", 'import { useQueries } from "@tanstack/react-query";'],
    [
      "eslint-config/constants.ts",
      'import { useInfiniteQuery } from "@tanstack/react-query";',
    ],
    ["vite.config.ts", 'import * as z from "zod/v4";'],
    ["vitest.config.ts", 'import { ResultAsync } from "neverthrow";'],
    [
      "vitest.config.ts",
      'import { ResultAsync } from "neverthrow/dist/index.cjs.js";',
    ],
    [
      "playwright.config.ts",
      'import { useQuery } from "@tanstack/react-query";',
    ],
    [
      "eslint-plugin-actalog/index.ts",
      'import { ResultAsync } from "neverthrow";',
    ],
    ["src/shared/utils/invariant/invariant.mod.ts", 'import "./other.mod";'],
    [
      "src/shared/utils/invariant/invariant.mod.ts",
      'import { ResultAsync } from "neverthrow";',
    ],
    ["src/shared/libs/ky/http-client.mod.server.ts", 'import "../other.mod";'],
    [
      "src/shared/libs/ky/http-client.mod.server.ts",
      'import { useQueries } from "@tanstack/react-query";',
    ],
    [
      "src/shared/libs/ky/http-client.mod.server.test.ts",
      'import { ResultAsync } from "neverthrow";',
    ],
    [
      "src/shared/libs/trpc/client/client-runtime.mod.test.ts",
      'import "./other.mod";',
    ],
    [
      "src/routes/index.tsx",
      'import { useQueryClient } from "@tanstack/react-query";',
    ],
    [
      "src/routes/index.tsx",
      'import { trpcContext } from "#/shared/libs/trpc/client/client-runtime.mod";',
    ],
    ["src/routes/index.tsx", 'import * as z from "zod/v4";'],
    ["src/routes/index.tsx", 'import { ResultAsync } from "neverthrow";'],
    [
      "src/routes/policy.server.ts",
      'import { trpcContext } from "#/shared/libs/trpc/client/client-runtime.mod";',
    ],
    [
      "src/routes/policy.server.ts",
      'import { useQueryClient } from "@tanstack/react-query";',
    ],
    [
      "src/routes/policy.server.ts",
      'import { useQuery } from "@tanstack/react-query";',
    ],
    ["src/routes/policy.server.ts", 'import "./other.mod";'],
    ["src/routes/-root.test.tsx", 'import { ResultAsync } from "neverthrow";'],
    [
      "scripts/check.ts",
      'import { useInfiniteQuery } from "@tanstack/react-query";',
    ],
    ["scripts/check.test.ts", 'import { ResultAsync } from "neverthrow";'],
    ["scripts/hard-clean.ts", 'import { rm } from "fs/promises";'],
    ["scripts/soft-clean.ts", 'import path from "path";'],
    ["e2e/home.test.ts", 'import { http } from "msw";'],
    ["e2e/home.test.ts", 'import { setupServer } from "msw/node";'],
    ["e2e/home.test.ts", 'import { useQueries } from "@tanstack/react-query";'],
  ])("rejects %s: %s", async (filePath, code) => {
    const [result] = await linter.lintText(code, { filePath });

    expect.assert(result != null);
    expect(result.messages).toEqual([
      expect.objectContaining({
        ruleId: "no-restricted-imports",
      }),
    ]);
  });

  it.each([
    [
      "src/shared/libs/ky/http-client.mod.server.ts",
      'import { ResultAsync } from "neverthrow";',
    ],
    [
      "src/routes/policy.server.ts",
      'import { ResultAsync } from "neverthrow";',
    ],
    ["scripts/check.ts", 'import { ResultAsync } from "neverthrow";'],
    ["scripts/check.test.mts", 'import { ResultAsync } from "neverthrow";'],
    [
      "scripts/check.ts",
      'import { ResultAsync } from "neverthrow/dist/index.cjs.js";',
    ],
    ["scripts/hard-clean.ts", 'import { rm } from "node:fs/promises";'],
    ["scripts/soft-clean.ts", 'import path from "node:path";'],
    [
      "src/routes/-root.test.tsx",
      'import { useQueryClient } from "@tanstack/react-query";',
    ],
    [
      "src/routes/-root.test.tsx",
      'import { trpcContext } from "#/shared/libs/trpc/client/client-runtime.mod";',
    ],
    [
      "src/routes/index.tsx",
      'import type { trpcContext } from "#/shared/libs/trpc/client/client-runtime.mod";',
    ],
    [
      "src/routes/index.tsx",
      'import type { useQueryClient } from "@tanstack/react-query";',
    ],
    [
      "src/shared/utils/invariant/invariant.mod.ts",
      'import type { useQueries } from "@tanstack/react-query";',
    ],
    [
      "src/shared/utils/invariant/invariant.mod.ts",
      'import * as z from "zod";',
    ],
  ])("allows %s: %s", async (filePath, code) => {
    const [result] = await linter.lintText(code, { filePath });

    expect.assert(result != null);
    expect(result.messages).toEqual([]);
  });
  it.each([
    'import { expectTypeOf as assertType } from "vitest";',
    'import * as vitest from "vitest";',
    'import { "expectTypeOf" as stringName } from "vitest";',
    'export { expectTypeOf as reExported } from "vitest";',
    'export * from "vitest";',
  ])(
    "rejects runtime Vitest assertion imports and exports: %s",
    async (code) => {
      const [result] = await linter.lintText(code, {
        filePath: "eslint-config/policy.test.ts",
      });

      expect.assert(result != null);
      expect(result.messages).toEqual([
        expect.objectContaining({
          ruleId: "no-restricted-imports",
        }),
      ]);
      expect(result.messages[0]?.message).toContain(
        "expectTypeOf tests a static type. Remove this assertion.",
      );
    },
  );

  it("allows type-only Vitest assertions and unrelated runtime imports", async () => {
    const [result] = await linter.lintText(
      `import {
  expect as expectTypeOf,
  type expectTypeOf as TypeAssertion,
} from "vitest";
import {
  expect as bridgedExpect,
  type expectTypeOf as BridgedTypeAssertion,
} from "./reexports.ts";
import type * as TypeNamespace from "vitest";
export type { expectTypeOf as ExportedType } from "vitest";
export { type expectTypeOf as InlineType, expect } from "vitest";
export type * from "vitest";
export { strictEqual as expectTypeOf } from "node:assert";
export { bridgedExpect, expectTypeOf as runtimeExpect };
export type { BridgedTypeAssertion, TypeAssertion, TypeNamespace };`,
      {
        filePath: "eslint-config/policy.test.ts",
      },
    );

    expect.assert(result != null);
    expect(result.messages).toEqual([]);
  });

  it.each([
    [
      "e2e/policy.test.ts",
      'import { expectTypeOf } from "vitest";',
      ["no-restricted-imports"],
    ],
    [
      "scripts/policy.test.mts",
      'import { expectTypeOf } from "vitest";',
      ["no-restricted-imports"],
    ],
    [
      "src/policy.test.mts",
      'import { expectTypeOf } from "vitest";',
      ["no-restricted-imports"],
    ],
    [
      "src/policy.mod.test.ts",
      'expectTypeOf("value");',
      ["no-restricted-globals"],
    ],
    ["src/policy.mod.ts", 'import { expectTypeOf } from "vitest";', []],
    [
      "eslint-config/policy.test.ts",
      'expectTypeOf("value");',
      ["no-restricted-globals"],
    ],
    [
      "scripts/policy.test.ts",
      'import { expectTypeOf } from "vitest";',
      ["no-restricted-imports"],
    ],
    [
      "src/policy.mod.server.test.ts",
      'import { expectTypeOf } from "vitest";',
      ["no-restricted-imports"],
    ],
    [
      "src/routes/-policy.test.tsx",
      'import { expectTypeOf } from "vitest";',
      ["no-restricted-imports"],
    ],
    [
      "src/policy.test.mts",
      'expectTypeOf("value");',
      ["no-restricted-globals"],
    ],
  ])(
    "checks static type assertions in %s: %s",
    async (filePath, code, ruleIds) => {
      const [result] = await linter.lintText(code, { filePath });
      expect.assert(result != null);
      expect(result.messages.map(({ ruleId }) => ruleId)).toEqual(ruleIds);
    },
  );
});
