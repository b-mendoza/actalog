import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { beforeAll, expect, it } from "vitest";

import actalog from "./index.ts";

const TYPED_LINT_SETUP_TIMEOUT_MS = 30_000;
const FILE_ORDER = new Intl.Collator("en");
const frontendDirectory = path.join(import.meta.dirname, "..");
const fixtureRoot = path.join(import.meta.dirname, "fixtures");
const BACKEND_SCOPE_FIXTURE = "backend-request-scope.server.test.ts";
const BACKEND_SCOPE_RULES = [
  "no-module-scope-http-client",
  "require-backend-request-signal",
  "require-relative-backend-path",
] as const;
const DIAGNOSTIC_SNAPSHOTS = ["diagnostics-1.txt", "diagnostics-2.txt"];

// The file-name rule reports every file in scope. Test it with the real config.
const fixtureRuleIds = Object.keys(actalog.rules).filter(
  (ruleId) => ruleId !== "require-module-file-name",
);
const rules = Object.fromEntries(
  fixtureRuleIds.map((ruleId) => [`actalog/${ruleId}`, "error"] as const),
);
const plugins: Record<string, ESLint.Plugin> = {
  // @ts-expect-error TS2322: The @typescript-eslint/utils rule context has members that the ESLint 10 rule context lacks, such as parserOptions and getAncestors.
  actalog,
};

const lintOptions: ESLint.Options = {
  overrideConfigFile: true,
  overrideConfig: [
    {
      files: ["**/*.{ts,tsx}"],
      languageOptions: {
        parser: tseslint.parser,
        parserOptions: {
          projectService: true,
          tsconfigRootDir: frontendDirectory,
        },
      },
      plugins,
      rules,
    },
  ],
};

const discoverFixturePairs = () => {
  const positive = new Set(readdirSync(path.join(fixtureRoot, "positive")));
  if (!positive.delete(BACKEND_SCOPE_FIXTURE)) {
    throw new Error(`Missing positive fixture: ${BACKEND_SCOPE_FIXTURE}`);
  }
  const ruleIds = fixtureRuleIds.toSorted(
    (left, right) => right.length - left.length,
  );
  const uncovered = new Set(ruleIds);
  const pairs = readdirSync(path.join(fixtureRoot, "negative")).map((file) => {
    if (!positive.delete(file)) {
      throw new Error(`Missing positive fixture: ${file}`);
    }
    const ruleId = ruleIds.find(
      (id) =>
        file === id || file.startsWith(`${id}.`) || file.startsWith(`${id}-`),
    );
    if (ruleId == null) {
      throw new Error(`No registered rule for fixture: ${file}`);
    }
    uncovered.delete(ruleId);
    return [ruleId, file] as const;
  });
  if (positive.size > 0) {
    throw new Error(`Missing negative fixtures: ${[...positive].join(", ")}`);
  }
  if (uncovered.size > 0) {
    throw new Error(
      `Missing fixture pairs for rules: ${[...uncovered].join(", ")}`,
    );
  }
  return pairs;
};

const fixturePairs = discoverFixturePairs();
const snapshots = Map.groupBy(
  DIAGNOSTIC_SNAPSHOTS.flatMap((file) =>
    readFileSync(path.join(import.meta.dirname, file), "utf-8")
      .trimEnd()
      .split("\n"),
  ),
  (line) => line.split("\t", 1)[0]?.split("/", 1)[0],
);
for (const fixture of snapshots.keys()) {
  if (fixturePairs.every(([, file]) => file !== fixture)) {
    throw new Error(`No negative fixture for diagnostic snapshot: ${fixture}`);
  }
}

const lintFixture = async (
  kind: "positive" | "negative",
  file: string,
  ...ruleIds: readonly string[]
) => {
  const root = path.join(fixtureRoot, kind);
  const fixture = path.join(root, file);
  const isDirectory = statSync(fixture).isDirectory();
  const linter = new ESLint({
    ...lintOptions,
    cwd: isDirectory ? fixture : frontendDirectory,
  });
  const results = await linter.lintFiles(isDirectory ? "." : fixture);

  expect(results.length).toBeGreaterThan(0);
  return results
    .toSorted((left, right) =>
      FILE_ORDER.compare(left.filePath, right.filePath),
    )
    .flatMap(({ filePath, messages }) => {
      expect(messages.filter((message) => message.ruleId == null)).toEqual([]);
      const relative = path.relative(root, filePath).split(path.sep).join("/");
      return messages
        .filter((message) =>
          ruleIds.some((id) => message.ruleId === `actalog/${id}`),
        )
        .map(
          ({ ruleId, message, line, column, endLine, endColumn }) =>
            `${relative}\t${JSON.stringify([ruleId, message, line, column, endLine, endColumn])}`,
        );
    });
};

beforeAll(async () => {
  const linter = new ESLint({ ...lintOptions, cwd: frontendDirectory });
  // Build the TypeScript program before the first test starts.
  await linter.lintFiles(import.meta.filename);
}, TYPED_LINT_SETUP_TIMEOUT_MS);

it("lints JavaScript files with the default parser without fatal errors", async () => {
  const linter = new ESLint({
    cwd: frontendDirectory,
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: ["**/*.js"],
        languageOptions: {
          parserOptions: {
            ecmaFeatures: { jsx: true },
          },
        },
        plugins,
        rules,
      },
    ],
  });
  const [result] = await linter.lintText(
    [
      'import { createStart } from "./bridge.js";',
      'import { vi } from "vitest";',
      "createStart(() => ({}));",
      "const handler = vi.fn();",
      "handler.mock.calls[0]?.[0].request.json();",
      'page.route("/api", () => undefined);',
      "page.waitForTimeout(500);",
      "export const view = () => <Provider client={cache} />;",
    ].join("\n"),
    { filePath: "default-parser-check.test.js" },
  );

  expect.assert(result != null);
  expect(result.fatalErrorCount).toBe(0);
  expect(result.messages).toContainEqual(
    expect.objectContaining({
      ruleId: "actalog/no-e2e-network-mock",
      line: 6,
    }),
  );
});

it.each(fixturePairs)("checks %s %s", async (ruleId, file) => {
  expect(await lintFixture("positive", file, ruleId)).toEqual([]);
  expect(await lintFixture("negative", file, ruleId)).toEqual(
    snapshots.get(file),
  );
});

it("allows backend client setup and synthetic requests in server tests", async () => {
  expect(
    await lintFixture(
      "positive",
      BACKEND_SCOPE_FIXTURE,
      ...BACKEND_SCOPE_RULES,
    ),
  ).toEqual([]);
});

it("checks render namespaces without a program", async () => {
  const linter = new ESLint({
    cwd: frontendDirectory,
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: ["**/*.ts"],
        languageOptions: { parser: tseslint.parser },
        plugins,
        rules: { "actalog/use-shared-render-helper": "error" },
      },
    ],
  });
  const [result] = await linter.lintText(
    `import fallback, * as solidTestingLibrary from "@solidjs/testing-library";
import type * as types from "@solidjs/testing-library";
import * as other from "other";
solidTestingLibrary.render(null); types.render(null); other.render(null); fallback.render(null);`,
    { filePath: "render.test.ts" },
  );
  expect(result?.messages).toMatchObject([
    { ruleId: "actalog/use-shared-render-helper", column: 1 },
  ]);
});

it("checks Solid Query bindings without a program", async () => {
  const linter = new ESLint({
    cwd: frontendDirectory,
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: ["**/*.tsx"],
        languageOptions: {
          parser: tseslint.parser,
          parserOptions: { ecmaFeatures: { jsx: true } },
        },
        plugins,
        rules: { "actalog/no-query-client-props": "error" },
      },
    ],
  });
  const [solidQueryResult] = await linter.lintText(
    [
      'import { QueryClientProvider, useQueryClient } from "@tanstack/solid-query";',
      "const cache = useQueryClient();",
      "export const views = [",
      "  <Child cache={useQueryClient()} />,",
      "  <QueryClientProvider client={cache}><Child /></QueryClientProvider>,",
      "];",
    ].join("\n"),
    { filePath: "solid-query.tsx" },
  );
  expect(solidQueryResult?.messages).toMatchObject([
    { ruleId: "actalog/no-query-client-props", line: 4 },
  ]);

  const [otherModuleResult] = await linter.lintText(
    [
      'import { QueryClientProvider, useQueryClient } from "other";',
      "const cache = useQueryClient();",
      "export const views = [",
      "  <Child cache={useQueryClient()} />,",
      "  <QueryClientProvider client={cache}><Child /></QueryClientProvider>,",
      "];",
    ].join("\n"),
    { filePath: "other-query.tsx" },
  );
  expect(otherModuleResult?.messages).toEqual([]);
});
