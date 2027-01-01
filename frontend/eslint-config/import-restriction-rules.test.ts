import { beforeAll, describe, expect, it } from "vitest";

import { SEVERITY_LEVELS } from "./constants.ts";
import { CONFIG_LOAD_TIMEOUT_MS, createSyntaxLinter } from "./syntax-linter.ts";

const NO_RESTRICTED_IMPORTS = "no-restricted-imports";
const NO_RESTRICTED_GLOBALS = "no-restricted-globals";

const useQueryImport = 'import { useQuery } from "@tanstack/solid-query";';
const useQueryClientImport =
  'import { useQueryClient } from "@tanstack/solid-query";';
const zodSubpathImport = 'import * as z from "zod/v4";';
const relativeSiblingImport = 'import "./other.mod";';
const resultImport = 'import { ResultAsync } from "neverthrow";';
const deepResultImport =
  'import { ResultAsync as DeepResultAsync } from "neverthrow/dist/index.cjs.js";';
const expectTypeImport = 'import { expectTypeOf } from "vitest";';

const importPolicyCases = [
  [
    "global code rejects restricted package paths and allows Solid Query APIs",
    "eslint.config.ts",
    [useQueryImport, zodSubpathImport, resultImport, deepResultImport].join(
      "\n",
    ),
    [
      { ruleId: NO_RESTRICTED_IMPORTS, line: 2 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 3 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 4 },
    ],
  ],
  [
    "ordinary source requires aliases and excludes results but allows Solid Query and Zod root",
    "src/shared/utils/invariant/invariant.mod.ts",
    [
      relativeSiblingImport,
      resultImport,
      useQueryImport,
      'import * as z from "zod";',
      expectTypeImport,
    ].join("\n"),
    [
      { ruleId: NO_RESTRICTED_IMPORTS, line: 1 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 2 },
    ],
  ],
  [
    "server modules allow results and Solid Query but still require aliases",
    "src/shared/libs/ky/http-client.mod.server.ts",
    ['import "../other.mod";', useQueryImport, resultImport].join("\n"),
    [{ ruleId: NO_RESTRICTED_IMPORTS, line: 1 }],
  ],
  [
    "server tests keep source and runtime assertion restrictions",
    "src/shared/libs/ky/http-client.mod.server.test.ts",
    [resultImport, relativeSiblingImport, expectTypeImport].join("\n"),
    [
      { ruleId: NO_RESTRICTED_IMPORTS, line: 1 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 2 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 3 },
    ],
  ],
  [
    "client routes require runtime context but permit type-only context",
    "src/routes/index.tsx",
    [
      useQueryClientImport,
      zodSubpathImport,
      resultImport,
      'import type { useQueryClient as ClientType } from "@tanstack/solid-query";',
      useQueryImport,
    ].join("\n"),
    [
      { ruleId: NO_RESTRICTED_IMPORTS, line: 1 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 2 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 3 },
    ],
  ],
  [
    "server routes require context and aliases but allow results",
    "src/routes/policy.server.ts",
    [useQueryClientImport, relativeSiblingImport, resultImport].join("\n"),
    [
      { ruleId: NO_RESTRICTED_IMPORTS, line: 1 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 2 },
    ],
  ],
  [
    "route tests may import context but not results or static assertions",
    "src/routes/-root.test.tsx",
    [resultImport, expectTypeImport, useQueryClientImport].join("\n"),
    [
      { ruleId: NO_RESTRICTED_IMPORTS, line: 1 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 2 },
    ],
  ],
  [
    "scripts allow result imports but reject Zod subpaths",
    "scripts/check.ts",
    [zodSubpathImport, resultImport, deepResultImport].join("\n"),
    [{ ruleId: NO_RESTRICTED_IMPORTS, line: 1 }],
  ],
  [
    "TypeScript script tests lose the result exception",
    "scripts/check.test.ts",
    [resultImport, expectTypeImport].join("\n"),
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
    "end-to-end tests reject MSW and keep assertion bans",
    "e2e/home.test.ts",
    [
      'import { http } from "msw";',
      'import { setupServer } from "msw/node";',
      expectTypeImport,
    ].join("\n"),
    [
      { ruleId: NO_RESTRICTED_IMPORTS, line: 1 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 2 },
      { ruleId: NO_RESTRICTED_IMPORTS, line: 3 },
    ],
  ],
  [
    "MTS script tests allow results but reject runtime type assertions",
    "scripts/check.test.mts",
    [resultImport, expectTypeImport].join("\n"),
    [{ ruleId: NO_RESTRICTED_IMPORTS, line: 2 }],
  ],
  [
    "generic MTS tests reject runtime and global type assertions only",
    "src/policy.test.mts",
    [
      'import { expectTypeOf as assertType } from "vitest";',
      'import type { expectTypeOf as TypeAssertion } from "vitest";',
      'import { expect } from "vitest";',
      'expectTypeOf("value");',
    ].join("\n"),
    [
      { ruleId: NO_RESTRICTED_IMPORTS, line: 1 },
      { ruleId: NO_RESTRICTED_GLOBALS, line: 4 },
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
