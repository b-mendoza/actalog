import { existsSync, realpathSync, statSync } from "node:fs";
import type { ResolveFnOutput, ResolveHookContext } from "node:module";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  createCjsRuleTesterSource,
  createCustomParserStubSource,
  createEsmRuleTesterSource,
  createImportXPluginStubSource,
  createImportXUtilitiesSource,
  createNodeTestStubSource,
  createOutdentSource,
  createReactPluginStubSource,
  createRuleStubSource,
  createTestRunnerStubSource,
  createTsParserStubSource,
  createUnicornTesterSource,
} from "./capture-stubs.ts";

export const STUB_PREFIX = "parity-stub://";

const FRONTEND_DIRECTORY = path.resolve(import.meta.dirname, "../..");
const SLUG_START_INDEX = 2;
const EXTENSION_SUFFIX_PATTERN = /\.(?:[cm]?[jt]s)$/v;

const RULE_TESTER_SPECIFIERS = new Set([
  "eslint",
  "eslint-v7",
  "eslint-v8",
  "eslint-v9",
  "@typescript-eslint/rule-tester",
  "#test-helpers",
]);

const RULE_TESTER_SUFFIXES = [
  "/rule-tester",
  "/rule-tester.js",
  "/rule-tester/rule-tester",
  "/rule-tester/rule-tester.js",
  "/ruleTester",
  "/ruleTester.ts",
  "/ruleTester.js",
  "/RuleTester",
  "/RuleTester.ts",
  "/RuleTester.js",
];

const NON_RULE_HELPER_SEGMENTS = [
  "/rules/utils/",
  "/rules/shared/",
  "/rules/ast/",
  "/rules/fix/",
  "/rules/rule/",
  "/rules/selectors/",
];

const TEST_DIRECTORY_SEGMENTS = ["/tests/", "/__tests__/", "/test/"];

const CUSTOM_PARSER_SPECIFIERS = new Set([
  "@babel/eslint-parser",
  "babel-eslint-parser-8-cjs",
  "@angular-eslint/template-parser",
  "vue-eslint-parser",
  "svelte-eslint-parser",
  "@html-eslint/parser",
  "@eslint/css",
  "@eslint/json",
  "@eslint/markdown",
  "eslint-plugin-toml",
  "hermes-eslint",
  "babel-eslint",
  "flow-parser",
]);

const TEST_RUNNER_SPECIFIERS = new Set(["@jest/globals", "vitest"]);

const FALLBACK_PACKAGE_ANCHORS = [
  "package.json",
  "node_modules/eslint/package.json",
  "node_modules/eslint-plugin-jsx-a11y-x/package.json",
  "node_modules/eslint-plugin-import-x/package.json",
  "node_modules/eslint-plugin-unicorn/package.json",
  "node_modules/typescript-eslint/package.json",
  "node_modules/@vitest/eslint-plugin/package.json",
  "node_modules/eslint-config-love/package.json",
];

// Upstream AST helpers import dependencies of the TypeScript ESLint plugin.
const typescriptPluginAnchor = createRequire(
  import.meta.resolve("typescript-eslint"),
).resolve("@typescript-eslint/eslint-plugin");

const FALLBACK_ANCHOR_URLS = [
  ...FALLBACK_PACKAGE_ANCHORS.map((relativePath) =>
    path.join(FRONTEND_DIRECTORY, relativePath),
  ),
  typescriptPluginAnchor,
]
  .filter((anchor) => existsSync(anchor))
  .map((anchor) => {
    const realAnchor = realpathSync(anchor);
    return {
      requireFromAnchor: createRequire(realAnchor),
      url: pathToFileURL(realAnchor).href,
    };
  });

const isRuleTesterPath = (specifier: string): boolean => {
  if (RULE_TESTER_SPECIFIERS.has(specifier)) {
    return true;
  }
  const normalized = specifier.replaceAll("\\", "/");
  return RULE_TESTER_SUFFIXES.some((suffix) => normalized.endsWith(suffix));
};

const isRuleImplementationPath = (
  specifier: string,
  adapter: string,
): boolean => {
  const normalized = specifier.replaceAll("\\", "/");
  if (NON_RULE_HELPER_SEGMENTS.some((part) => normalized.includes(part))) {
    return false;
  }
  const hasRulesSegment =
    normalized.includes("/lib/rules/") ||
    normalized.includes("/src/rules/") ||
    normalized.includes("/rules/");
  if (!hasRulesSegment) {
    return false;
  }
  if (adapter === "import-x" && normalized.includes("test/rules/")) {
    return false;
  }
  return TEST_DIRECTORY_SEGMENTS.every((part) => !normalized.includes(part));
};

const inferStubRuleName = (specifier: string, fallback: string): string => {
  const base = path.basename(specifier).replace(EXTENSION_SUFFIX_PATTERN, "");
  return base !== "index" && base.length > 0 ? base : fallback;
};

const isRegularFile = (candidate: string): boolean => {
  try {
    return statSync(candidate).isFile();
  } catch {
    return false;
  }
};

export const resolveRelativeTsCandidate = (
  specifier: string,
  parentURL: string | undefined,
): string | null => {
  if (parentURL?.startsWith("file:") !== true) {
    return null;
  }
  const parentDirectory = path.dirname(fileURLToPath(parentURL));
  const rawTarget = path.resolve(parentDirectory, specifier);
  const candidates = [
    ...(rawTarget.endsWith(".js")
      ? [
          `${rawTarget.slice(0, -".js".length)}.ts`,
          `${rawTarget.slice(0, -".js".length)}.tsx`,
        ]
      : []),
    rawTarget,
    `${rawTarget}.ts`,
    `${rawTarget}.tsx`,
    `${rawTarget}.js`,
    `${rawTarget}.mjs`,
    `${rawTarget}.cjs`,
    path.join(rawTarget, "index.ts"),
    path.join(rawTarget, "index.js"),
  ];
  const matched = candidates.find((candidate) => isRegularFile(candidate));
  return matched == null ? null : pathToFileURL(matched).href;
};

interface VirtualModule {
  readonly format: "commonjs" | "module";
  readonly source: string;
}

const VIRTUAL_STUB_LOADERS: Readonly<
  Record<string, (isCjs: boolean, slug: string) => VirtualModule>
> = {
  "custom-parser": (isCjs) => ({
    format: isCjs ? "commonjs" : "module",
    source: createCustomParserStubSource(isCjs),
  }),
  "import-x-plugin": () => ({
    format: "module",
    source: createImportXPluginStubSource(),
  }),
  "import-x-utils": () => ({
    format: "module",
    source: createImportXUtilitiesSource(),
  }),
  "node-test": () => ({
    format: "module",
    source: createNodeTestStubSource(),
  }),
  outdent: () => ({ format: "module", source: createOutdentSource() }),
  "react-plugin": (isCjs) => ({
    format: isCjs ? "commonjs" : "module",
    source: createReactPluginStubSource(isCjs),
  }),
  "rule-tester": (isCjs) => ({
    format: isCjs ? "commonjs" : "module",
    source: isCjs ? createCjsRuleTesterSource() : createEsmRuleTesterSource(),
  }),
  "test-runner": (isCjs) => ({
    format: isCjs ? "commonjs" : "module",
    source: createTestRunnerStubSource(isCjs),
  }),
  "ts-parser": (isCjs) => ({
    format: isCjs ? "commonjs" : "module",
    source: createTsParserStubSource(isCjs),
  }),
  "unicorn-tester": () => ({
    format: "module",
    source: createUnicornTesterSource(),
  }),
};

export const loadVirtualStub = (url: string): VirtualModule => {
  const parts = url.slice(STUB_PREFIX.length).split("/");
  const kind = parts[0] ?? "";
  const isCjs = parts[1] === "cjs";
  const slug = decodeURIComponent(parts.slice(SLUG_START_INDEX).join("/"));
  const loader = VIRTUAL_STUB_LOADERS[kind];
  if (loader != null) {
    return loader(isCjs, slug);
  }
  return {
    format: isCjs ? "commonjs" : "module",
    source: createRuleStubSource(slug, isCjs),
  };
};

const resolveUnicornStub = (specifier: string): string | null => {
  if (
    specifier.endsWith("/utils/test.js") ||
    specifier.endsWith("./utils/test.js")
  ) {
    return `${STUB_PREFIX}unicorn-tester/esm/unicorn`;
  }
  return specifier === "../index.js"
    ? `${STUB_PREFIX}react-plugin/esm/unicorn-index`
    : null;
};

const resolveImportXStub = (specifier: string): string | null => {
  if (specifier === "../utils.js" || specifier === "../utils") {
    return `${STUB_PREFIX}import-x-utils/esm/utils`;
  }
  if (
    specifier === "eslint-plugin-import-x" ||
    specifier.startsWith("eslint-plugin-import-x/config/")
  ) {
    return `${STUB_PREFIX}import-x-plugin/esm/plugin`;
  }
  return null;
};

const resolveAdapterSpecificStub = (
  specifier: string,
  adapter: string,
): string | null => {
  if (adapter === "unicorn") {
    return resolveUnicornStub(specifier);
  }
  if (adapter === "import-x") {
    return resolveImportXStub(specifier);
  }
  return null;
};

const resolveSpecialPackageStub = (
  specifier: string,
  format: string,
): string | null => {
  if (specifier === "outdent") {
    return `${STUB_PREFIX}outdent/esm/outdent`;
  }
  if (specifier === "node:test") {
    return `${STUB_PREFIX}node-test/esm/node-test`;
  }
  if (TEST_RUNNER_SPECIFIERS.has(specifier)) {
    return `${STUB_PREFIX}test-runner/${format}/runner`;
  }
  if (
    specifier === "eslint-plugin-react-hooks" ||
    specifier.endsWith("/shared/ReactCompiler")
  ) {
    return `${STUB_PREFIX}react-plugin/${format}/react-hooks`;
  }
  return null;
};

const resolveParserStub = (
  specifier: string,
  format: string,
): string | null => {
  if (CUSTOM_PARSER_SPECIFIERS.has(specifier)) {
    return `${STUB_PREFIX}custom-parser/${format}/${encodeURIComponent(specifier)}`;
  }
  if (
    specifier.startsWith("@typescript-eslint/parser") ||
    specifier.endsWith("/scripts/parsers.js")
  ) {
    return `${STUB_PREFIX}ts-parser/${format}/ts-parser`;
  }
  return null;
};

export const resolveStubUrl = (
  specifier: string,
  context: {
    readonly adapter: string;
    readonly currentRuleName: string;
    readonly isCjs: boolean;
  },
): string | null => {
  const format = context.isCjs ? "cjs" : "esm";
  if (isRuleTesterPath(specifier)) {
    return `${STUB_PREFIX}rule-tester/${format}/rule-tester`;
  }
  const directMatch =
    resolveAdapterSpecificStub(specifier, context.adapter) ??
    resolveSpecialPackageStub(specifier, format) ??
    resolveParserStub(specifier, format);
  if (directMatch != null) {
    return directMatch;
  }
  if (isRuleImplementationPath(specifier, context.adapter)) {
    const slug = inferStubRuleName(specifier, context.currentRuleName);
    return `${STUB_PREFIX}rule/${format}/${encodeURIComponent(slug)}`;
  }
  return null;
};

export const resolveViaFallbackAnchors = (
  specifier: string,
  context: ResolveHookContext,
  nextResolve: (
    specifier: string,
    context?: ResolveHookContext,
  ) => ResolveFnOutput,
): ResolveFnOutput | null => {
  for (const anchor of FALLBACK_ANCHOR_URLS) {
    try {
      return nextResolve(specifier, {
        ...context,
        parentURL: anchor.url,
      });
    } catch {
      try {
        return {
          shortCircuit: true,
          url: pathToFileURL(anchor.requireFromAnchor.resolve(specifier)).href,
        };
      } catch {
        // Try next anchor.
      }
    }
  }
  return null;
};
