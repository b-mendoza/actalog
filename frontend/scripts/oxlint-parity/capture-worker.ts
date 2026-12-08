import { existsSync, readFileSync, realpathSync } from "node:fs";
import type {
  LoadFnOutput,
  LoadHookContext,
  ResolveFnOutput,
  ResolveHookContext,
} from "node:module";
import { createRequire, registerHooks } from "node:module";
import path from "node:path";
import process from "node:process";
import { text } from "node:stream/consumers";
import { fileURLToPath, pathToFileURL } from "node:url";

import ts from "typescript";
import * as z from "zod";

import type { CaptureState } from "./capture-normalizer.ts";
import { recordRuleTesterRun } from "./capture-normalizer.ts";
import {
  loadVirtualStub,
  resolveRelativeTsCandidate,
  resolveStubUrl,
  resolveViaFallbackAnchors,
  STUB_PREFIX,
} from "./capture-resolve.ts";
import { COLLECTOR_SYMBOL_KEY } from "./capture-stubs.ts";
import { captureRequestSchema } from "./types.ts";

const packageTypeSchema = z.object({
  type: z.string().trim().optional(),
});

const DEFAULT_CONFIG_TYPE_ERROR =
  "RuleTester.setDefaultConfig: config must be an object";

const defaultConfigInputSchema = z.custom<Record<string, unknown>>(
  (value): value is Record<string, unknown> =>
    typeof value === "object" && value != null,
  DEFAULT_CONFIG_TYPE_ERROR,
);

const REQUIRE_CALL_PATTERN = /\brequire\s*\(/v;
const REQUIRE_DECLARATION_PATTERN =
  /\b(?:const|let|var|as|function)\s+require\b/v;

const noopCallback = (): void => {
  // Intentionally empty lifecycle hook shim for test capture.
};

const invokeSafely = (
  callback: unknown,
  argumentsList: readonly unknown[],
): void => {
  if (typeof callback !== "function") {
    return;
  }
  try {
    Reflect.apply(callback, undefined, [...argumentsList]);
  } catch {
    // Ignore unrelated test assertions during RuleTester capture.
  }
};

const installTestGlobals = (): void => {
  const target: Record<string, unknown> = globalThis;
  const runSuite = Object.assign(
    (_name: unknown, callback?: unknown) => {
      invokeSafely(callback, []);
    },
    {
      each:
        (items: unknown) =>
        (_name: unknown, callback?: unknown): void => {
          if (!Array.isArray(items)) {
            return;
          }
          for (const item of items) {
            invokeSafely(callback, Array.isArray(item) ? item : [item]);
          }
        },
      for:
        (items: unknown) =>
        (_name: unknown, callback?: unknown): void => {
          if (!Array.isArray(items)) {
            return;
          }
          for (const item of items) {
            invokeSafely(callback, [item]);
          }
        },
      only: (_name: unknown, callback?: unknown) => {
        invokeSafely(callback, []);
      },
      skip: noopCallback,
    },
  );
  target["describe"] = runSuite;
  target["it"] = runSuite;
  target["test"] = runSuite;
  target["beforeAll"] = noopCallback;
  target["afterAll"] = noopCallback;
  target["beforeEach"] = noopCallback;
  target["afterEach"] = noopCallback;
};

const isCjsPackage = (sourceRoot: string): boolean => {
  const packagePath = path.join(sourceRoot, "package.json");
  if (!existsSync(packagePath)) {
    return true;
  }
  const parsed = packageTypeSchema.parse(
    JSON.parse(readFileSync(packagePath, "utf-8")),
  );
  return parsed.type !== "module";
};

const loadSingleTestFile = async (
  filePath: string,
  sourceRoot: string,
): Promise<void> => {
  const extension = path.extname(filePath).toLowerCase();
  if (
    extension === ".cjs" ||
    (extension === ".js" && isCjsPackage(sourceRoot))
  ) {
    const localRequire = createRequire(filePath);
    localRequire(filePath);
    return;
  }
  const moduleUrl = pathToFileURL(filePath).href;
  // eslint-disable-next-line no-unsanitized/method -- Loads pinned SHA-256-verified upstream test files inside the isolated capture worker.
  await import(moduleUrl);
};

const transpileUpstreamTs = (filePath: string): string => {
  const raw = readFileSync(filePath, "utf-8");
  const transpiled = ts.transpileModule(raw, {
    compilerOptions: {
      jsx: ts.JsxEmit.Preserve,
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ESNext,
    },
    fileName: filePath,
  }).outputText;
  return REQUIRE_CALL_PATTERN.test(transpiled) &&
    !REQUIRE_DECLARATION_PATTERN.test(transpiled)
    ? `import { createRequire as __parityCreateRequire } from "node:module";\nconst require = __parityCreateRequire(import.meta.url);\n${transpiled}`
    : transpiled;
};

const isUpstreamTsFileUrl = (url: string, sourceRoot: string): boolean =>
  url.startsWith("file:") &&
  (url.endsWith(".ts") || url.endsWith(".tsx")) &&
  fileURLToPath(url).startsWith(sourceRoot);

const handleLoadHook = (
  url: string,
  context: LoadHookContext,
  options: {
    readonly nextLoad: (url: string, context?: LoadHookContext) => LoadFnOutput;
    readonly sourceRoot: string;
  },
): LoadFnOutput => {
  if (url.startsWith(STUB_PREFIX)) {
    const stub = loadVirtualStub(url);
    return { format: stub.format, shortCircuit: true, source: stub.source };
  }
  if (isUpstreamTsFileUrl(url, options.sourceRoot)) {
    return {
      format: "module",
      shortCircuit: true,
      source: transpileUpstreamTs(fileURLToPath(url)),
    };
  }
  try {
    return options.nextLoad(url, context);
  } catch (error: unknown) {
    if (url.startsWith("file:") && url.endsWith(".json")) {
      return {
        format: "module",
        shortCircuit: true,
        source: `export default ${readFileSync(fileURLToPath(url), "utf-8")};\n`,
      };
    }
    throw error;
  }
};

const handleResolveError = (
  specifier: string,
  context: ResolveHookContext,
  options: {
    readonly activeFallbacks: Set<string>;
    readonly nextResolve: (
      specifier: string,
      context?: ResolveHookContext,
    ) => ResolveFnOutput;
  },
): ResolveFnOutput | null => {
  if (specifier.startsWith(".")) {
    const candidate = resolveRelativeTsCandidate(specifier, context.parentURL);
    return candidate == null ? null : { shortCircuit: true, url: candidate };
  }
  if (options.activeFallbacks.size > 0 || specifier.startsWith("node:")) {
    return null;
  }
  options.activeFallbacks.add(specifier);
  try {
    return resolveViaFallbackAnchors(specifier, context, options.nextResolve);
  } finally {
    options.activeFallbacks.delete(specifier);
  }
};

const resolveRealSourceRoot = (sourceRoot: string): string | undefined => {
  try {
    return realpathSync(sourceRoot);
  } catch {
    return undefined;
  }
};

const createCollector = (
  state: CaptureState,
  fixturesRootDirectory: string,
) => {
  let defaultRuleTesterConfig: Record<string, unknown> = { rules: {} };
  return {
    fixturesRootDir: fixturesRootDirectory,
    getCurrentRuleName: () => state.activeTarget?.ruleName ?? "",
    getDefaultConfig: () => defaultRuleTesterConfig,
    recordRun: (testerConfig: unknown, tests: unknown) => {
      recordRuleTesterRun(state, testerConfig, tests);
    },
    resetDefaultConfig: () => {
      defaultRuleTesterConfig = { rules: {} };
    },
    setDefaultConfig: (config: unknown) => {
      const parsed = defaultConfigInputSchema.safeParse(config);
      if (!parsed.success) {
        throw new TypeError(DEFAULT_CONFIG_TYPE_ERROR);
      }
      defaultRuleTesterConfig = parsed.data;
      const { rules } = defaultRuleTesterConfig;
      defaultRuleTesterConfig["rules"] = Boolean(rules) ? rules : {};
    },
  };
};

const runCaptureWorker = async (): Promise<void> => {
  const input = captureRequestSchema.parse(
    JSON.parse(await text(process.stdin)),
  );
  const realSourceRoot = resolveRealSourceRoot(input.sourceRoot);
  const state: CaptureState = {
    cases: [],
    failures: [],
    ...(realSourceRoot != null && { realSourceRoot }),
    sourceRoot: input.sourceRoot,
  };
  installTestGlobals();
  Reflect.set(
    globalThis,
    Symbol.for(COLLECTOR_SYMBOL_KEY),
    createCollector(state, input.fixturesRootDir ?? ""),
  );

  const activeFallbacks = new Set<string>();
  const hooks = registerHooks({
    load(url, context, nextLoad) {
      return handleLoadHook(url, context, {
        nextLoad,
        sourceRoot: input.sourceRoot,
      });
    },
    resolve(specifier, context, nextResolve) {
      const stubUrl = resolveStubUrl(specifier, {
        adapter: input.adapter,
        currentRuleName: state.activeTarget?.ruleName ?? "",
        isCjs: context.conditions.includes("require"),
      });
      if (stubUrl != null) {
        return { shortCircuit: true, url: stubUrl };
      }
      try {
        return nextResolve(specifier, context);
      } catch (error: unknown) {
        const recovered = handleResolveError(specifier, context, {
          activeFallbacks,
          nextResolve,
        });
        if (recovered != null) {
          return recovered;
        }
        throw error;
      }
    },
  });

  try {
    for (const file of input.files) {
      state.activeTarget = file;
      try {
        // oxlint-disable-next-line no-await-in-loop -- Capture files sequentially because state.activeTarget tracks the active rule.
        await loadSingleTestFile(file.filePath, input.sourceRoot);
      } catch (error: unknown) {
        state.failures.push({
          error: error instanceof Error ? error.message : String(error),
          filePath: file.filePath,
          kind: "load-error",
          ruleName: file.ruleName,
        });
      }
    }
  } finally {
    hooks.deregister();
  }

  process.stdout.write(
    JSON.stringify({ cases: state.cases, failures: state.failures }),
  );
};

await runCaptureWorker();
