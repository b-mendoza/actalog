import { beforeAll, describe, expect, it } from "vitest";

import { SEVERITY_LEVELS } from "./constants.ts";
import { CONFIG_LOAD_TIMEOUT_MS, createSyntaxLinter } from "./syntax-linter.ts";

const NO_RESTRICTED_IMPORTS = "no-restricted-imports";
const NO_RESTRICTED_GLOBALS = "no-restricted-globals";

const useQueriesImport = 'import { useQueries } from "@tanstack/react-query";';
const useInfiniteQueryImport =
  'import { useInfiniteQuery } from "@tanstack/react-query";';
const useQueryImport = 'import { useQuery } from "@tanstack/react-query";';
const useQueryClientImport =
  'import { useQueryClient } from "@tanstack/react-query";';
const trpcContextImport =
  'import { trpcContext } from "#/shared/libs/trpc/client/client-runtime.mod";';
const zodRootImport = 'import * as z from "zod";';
const zodSubpathImport = 'import * as z from "zod/v4";';
const relativeSiblingImport = 'import "./other.mod";';
const effectRootImport = 'import * as EffectRoot from "effect";';
const effectSchemaImport = 'import * as Schema from "effect/Schema";';
const effectSchemaTypeImport =
  'import type * as SchemaType from "effect/Schema";';
const effectProgramImport = 'import * as Effect from "effect/Effect";';
const effectProgramTypeImport =
  'import type * as EffectType from "effect/Effect";';
const effectHttpUmbrellaImport = 'import * as Http from "effect/http";';
const effectHttpClientImport =
  'import * as HttpClient from "effect/http/HttpClient";';
const effectHttpClientTypeImport =
  'import type * as HttpClientType from "effect/http/HttpClient";';
const effectObservabilityUmbrellaImport =
  'import * as Observability from "effect/observability";';
const effectOtlpImport = 'import * as Otlp from "effect/observability/Otlp";';
const effectManagedRuntimeImport =
  'import * as ManagedRuntime from "effect/ManagedRuntime";';
const effectPlatformImport = 'import * as Platform from "@effect/platform";';
const expectTypeImport = 'import { expectTypeOf } from "vitest";';

const importPolicyCases = [
  [
    "global code rejects non-suspense hooks, Zod subpaths, and Effect packages",
    "eslint.config.ts",
    [
      useQueriesImport,
      useInfiniteQueryImport,
      useQueryImport,
      zodSubpathImport,
      effectRootImport,
      effectSchemaImport,
      effectProgramImport,
      effectPlatformImport,
      zodRootImport,
    ].join("\n"),
    [
      { ruleId: NO_RESTRICTED_IMPORTS, line: 1 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 2 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 3 },
      {
        ruleId: NO_RESTRICTED_IMPORTS,
        line: 4,
        message:
          "'zod/v4' import is restricted from being used by a pattern. Tooling uses the Zod package root. Replace this subpath with `import * as z from \"zod\"`.",
      },
      {
        ruleId: NO_RESTRICTED_IMPORTS,
        line: 5,
        message:
          '\'effect\' import is restricted from being used by a pattern. Effect modules require namespace imports from their subpaths. Replace this import with `import * as Schema from "effect/Schema"` for schemas or `import * as Effect from "effect/Effect"` for programs. Do not import the package root or re-export its modules.',
      },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 6 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 7 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 8 },
    ],
  ],
  [
    "browser source permits only effect/Schema, requires aliases, and bans Zod and server Effect modules",
    "src/shared/utils/invariant/invariant.mod.ts",
    [
      relativeSiblingImport,
      zodRootImport,
      zodSubpathImport,
      effectRootImport,
      effectProgramImport,
      effectProgramTypeImport,
      effectHttpClientImport,
      effectSchemaImport,
      effectSchemaTypeImport,
      'import type { useQueries } from "@tanstack/react-query";',
      expectTypeImport,
    ].join("\n"),
    [
      { ruleId: NO_RESTRICTED_IMPORTS, line: 1 },
      {
        ruleId: NO_RESTRICTED_IMPORTS,
        line: 2,
        message:
          "'zod' import is restricted from being used by a pattern. Application validation must use the shared Effect Schema contract. Replace Zod with `import * as Schema from \"effect/Schema\"` and derive the value type from schema.Type.",
      },
      {
        ruleId: NO_RESTRICTED_IMPORTS,
        line: 3,
        message:
          "'zod/v4' import is restricted from being used by a pattern. Application validation must use the shared Effect Schema contract. Replace Zod with `import * as Schema from \"effect/Schema\"` and derive the value type from schema.Type.",
      },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 4 },
      {
        ruleId: NO_RESTRICTED_IMPORTS,
        line: 5,
        message:
          "'effect/Effect' import is restricted from being used by a pattern. Only effect/Schema is available to application browser code. Move the Effect program, HTTP client or telemetry into a .mod.server.ts file and call it through a server function.",
      },
      {
        ruleId: NO_RESTRICTED_IMPORTS,
        line: 6,
        message:
          "'effect/Effect' import is restricted from being used by a pattern. Only effect/Schema is available to application browser code. Move the Effect program, HTTP client or telemetry into a .mod.server.ts file and call it through a server function.",
      },
      {
        ruleId: NO_RESTRICTED_IMPORTS,
        line: 7,
        message:
          "'effect/http/HttpClient' import is restricted from being used by a pattern. Only effect/Schema is available to application browser code. Move the Effect program, HTTP client or telemetry into a .mod.server.ts file and call it through a server function.",
      },
    ],
  ],
  [
    "ordinary server modules allow Effect subpaths but block transport, telemetry, ManagedRuntime, umbrellas, and Zod",
    "src/domains/landing/landing-page-data.mod.server.ts",
    [
      'import "../other.mod";',
      useQueriesImport,
      useQueryImport,
      zodRootImport,
      effectRootImport,
      effectHttpUmbrellaImport,
      effectObservabilityUmbrellaImport,
      effectHttpClientImport,
      effectHttpClientTypeImport,
      effectOtlpImport,
      effectManagedRuntimeImport,
      effectPlatformImport,
      effectProgramImport,
      effectProgramTypeImport,
      effectSchemaImport,
    ].join("\n"),
    [
      { ruleId: NO_RESTRICTED_IMPORTS, line: 1 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 2 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 3 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 4 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 5 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 6 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 7 },
      {
        ruleId: NO_RESTRICTED_IMPORTS,
        line: 8,
        message:
          "'effect/http/HttpClient' import is restricted from being used by a pattern. This import bypasses the shared HTTP deadlines, retry policy and cleanup. Use getHealth(schema) or postEarlyAccess(row) from #/shared/libs/http/http-client.mod.server.",
      },
      {
        ruleId: NO_RESTRICTED_IMPORTS,
        line: 9,
        message:
          "'effect/http/HttpClient' import is restricted from being used by a pattern. This import bypasses the shared HTTP deadlines, retry policy and cleanup. Use getHealth(schema) or postEarlyAccess(row) from #/shared/libs/http/http-client.mod.server.",
      },
      {
        ruleId: NO_RESTRICTED_IMPORTS,
        line: 10,
        message:
          "'effect/observability/Otlp' import is restricted from being used by a pattern. Direct telemetry can expose private data. Use runtime.run for the operation and the request DiagnosticsService for attempt details.",
      },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 11 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 12 },
    ],
  ],
  [
    "HTTP adapter allows effect/http/* but still blocks telemetry, ManagedRuntime, umbrellas, aliases, and Zod",
    "src/shared/libs/http/http-client.mod.server.ts",
    [
      effectHttpClientImport,
      effectHttpClientTypeImport,
      effectProgramImport,
      effectHttpUmbrellaImport,
      effectOtlpImport,
      effectManagedRuntimeImport,
      zodRootImport,
      relativeSiblingImport,
      useQueryImport,
    ].join("\n"),
    [
      { ruleId: NO_RESTRICTED_IMPORTS, line: 4 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 5 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 6 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 7 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 8 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 9 },
    ],
  ],
  [
    "request runtime allows effect/http/* but still blocks telemetry and ManagedRuntime",
    "src/shared/libs/effect/request-runtime.mod.server.ts",
    [
      effectHttpClientImport,
      effectProgramImport,
      effectOtlpImport,
      effectManagedRuntimeImport,
    ].join("\n"),
    [
      { ruleId: NO_RESTRICTED_IMPORTS, line: 3 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 4 },
    ],
  ],
  [
    "telemetry module allows effect/http/* and effect/observability/* but still blocks ManagedRuntime and umbrellas",
    "src/shared/libs/effect/telemetry.mod.server.ts",
    [
      effectHttpClientImport,
      effectOtlpImport,
      effectProgramImport,
      effectObservabilityUmbrellaImport,
      effectManagedRuntimeImport,
    ].join("\n"),
    [
      { ruleId: NO_RESTRICTED_IMPORTS, line: 4 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 5 },
    ],
  ],
  [
    "server tests allow Effect subpaths including transport and telemetry while keeping alias, Zod, and assertion bans",
    "src/shared/libs/http/http-client.mod.server.test.ts",
    [
      effectProgramImport,
      effectHttpClientImport,
      effectOtlpImport,
      effectManagedRuntimeImport,
      zodRootImport,
      relativeSiblingImport,
      expectTypeImport,
      effectRootImport,
    ].join("\n"),
    [
      { ruleId: NO_RESTRICTED_IMPORTS, line: 5 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 6 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 7 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 8 },
    ],
  ],
  [
    "client routes require runtime context and permit effect/Schema only",
    "src/routes/index.tsx",
    [
      useQueryClientImport,
      trpcContextImport,
      zodRootImport,
      effectProgramImport,
      effectSchemaImport,
      'import type { trpcContext as ContextType } from "#/shared/libs/trpc/client/client-runtime.mod";',
      'import type { useQueryClient as ClientType } from "@tanstack/react-query";',
    ].join("\n"),
    [
      { ruleId: NO_RESTRICTED_IMPORTS, line: 1 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 2 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 3 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 4 },
    ],
  ],
  [
    "server routes require context and aliases, allow Effect subpaths, and block transport, telemetry, and Zod",
    "src/routes/policy.server.ts",
    [
      trpcContextImport,
      useQueryClientImport,
      useQueryImport,
      relativeSiblingImport,
      effectHttpClientImport,
      zodRootImport,
      effectProgramImport,
      effectSchemaImport,
    ].join("\n"),
    [
      { ruleId: NO_RESTRICTED_IMPORTS, line: 1 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 2 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 3 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 4 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 5 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 6 },
    ],
  ],
  [
    "route tests may import context and effect/Schema but not Effect programs, Zod, or static assertions",
    "src/routes/-root.test.tsx",
    [
      effectProgramImport,
      zodRootImport,
      expectTypeImport,
      useQueryClientImport,
      trpcContextImport,
      effectSchemaImport,
    ].join("\n"),
    [
      { ruleId: NO_RESTRICTED_IMPORTS, line: 1 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 2 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 3 },
    ],
  ],
  [
    "scripts allow Effect subpaths and Zod root but reject non-suspense hooks, Zod subpaths, Effect root, and telemetry",
    "scripts/check.ts",
    [
      useInfiniteQueryImport,
      zodSubpathImport,
      effectRootImport,
      effectOtlpImport,
      zodRootImport,
      effectProgramImport,
      effectSchemaImport,
    ].join("\n"),
    [
      { ruleId: NO_RESTRICTED_IMPORTS, line: 1 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 2 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 3 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 4 },
    ],
  ],
  [
    "TypeScript script tests lose the Effect exception and keep Zod root and assertion bans",
    "scripts/check.test.ts",
    [effectProgramImport, expectTypeImport, zodRootImport].join("\n"),
    [
      { ruleId: NO_RESTRICTED_IMPORTS, line: 1 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 2 },
    ],
  ],
  [
    "hard clean requires node-prefixed subpaths",
    "scripts/hard-clean.ts",
    [
      'import { rm } from "fs/promises";',
      'import { rm as remove } from "node:fs/promises";',
    ].join("\n"),
    [{ ruleId: NO_RESTRICTED_IMPORTS, line: 1 }],
  ],
  [
    "soft clean requires node-prefixed built-ins",
    "scripts/soft-clean.ts",
    ['import path from "path";', 'import nodePath from "node:path";'].join(
      "\n",
    ),
    [{ ruleId: NO_RESTRICTED_IMPORTS, line: 1 }],
  ],
  [
    "end-to-end tests reject MSW and Effect and keep Query and assertion bans",
    "e2e/home.test.ts",
    [
      'import { http } from "msw";',
      'import { setupServer } from "msw/node";',
      useQueriesImport,
      expectTypeImport,
      effectSchemaImport,
      zodRootImport,
    ].join("\n"),
    [
      { ruleId: NO_RESTRICTED_IMPORTS, line: 1 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 2 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 3 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 4 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 5 },
    ],
  ],
  [
    "MTS script tests allow Effect subpaths but reject runtime type assertions",
    "scripts/check.test.mts",
    [effectProgramImport, expectTypeImport].join("\n"),
    [{ ruleId: NO_RESTRICTED_IMPORTS, line: 2 }],
  ],
  [
    "generic MTS tests under src reject Zod and runtime and global type assertions",
    "src/policy.test.mts",
    [
      'import { expectTypeOf as assertType } from "vitest";',
      'import type { expectTypeOf as TypeAssertion } from "vitest";',
      'import { expect } from "vitest";',
      zodRootImport,
      'expectTypeOf("value");',
    ].join("\n"),
    [
      { ruleId: NO_RESTRICTED_IMPORTS, line: 1 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 4 },
      { ruleId: NO_RESTRICTED_GLOBALS, line: 5 },
    ],
  ],
] as const;

describe("effective import restrictions after the Oxlint bridge", () => {
  const linter = createSyntaxLinter(
    new Set([NO_RESTRICTED_IMPORTS, NO_RESTRICTED_GLOBALS]),
  );

  // Allow time for the cold load of eslint.config.ts and its plugins.
  beforeAll(async () => {
    await linter.calculateConfigForFile("eslint.config.ts");
  }, CONFIG_LOAD_TIMEOUT_MS);

  it.each(importPolicyCases)(
    "%s",
    async (...[_title, filePath, code, expectedReports]) => {
      const [result] = await linter.lintText(code, { filePath });

      expect.assert(result != null);
      expect(result.fatalErrorCount).toBe(0);
      expect(result.messages).toMatchObject(
        expectedReports.map((report) => ({
          ...report,
          severity: SEVERITY_LEVELS.Error,
        })),
      );
    },
  );
});
