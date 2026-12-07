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
import { fileURLToPath, pathToFileURL } from "node:url";

import ts from "typescript";
import * as z from "zod";

import type { CaptureState } from "./capture-normalizer.ts";
import {
  COLLECTOR_SYMBOL_KEY,
  recordRuleTesterRun,
} from "./capture-normalizer.ts";
import {
  loadVirtualStub,
  resolveRelativeTsCandidate,
  resolveStubUrl,
  resolveViaFallbackAnchors,
  STUB_PREFIX,
} from "./capture-resolve.ts";

export const CAPTURE_WORKER_FILENAME = import.meta.filename;

const nonEmptyStringSchema = z.string().trim().min(1);
const workerFileTargetSchema = z.object({
  filePath: nonEmptyStringSchema,
  ruleName: nonEmptyStringSchema,
});

const workerInputSchema = z.object({
  adapter: nonEmptyStringSchema,
  files: z.array(workerFileTargetSchema),
  fixturesRootDir: z.string().trim().optional(),
  sourceRoot: nonEmptyStringSchema,
});

const packageTypeSchema = z.object({
  type: z.string().trim().optional(),
});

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

const isUpstreamTsFileUrl = (url: string, sourceRoot: string): boolean => {
  if (!url.startsWith("file:")) {
    return false;
  }
  if (!url.endsWith(".ts") && !url.endsWith(".tsx")) {
    return false;
  }
  return fileURLToPath(url).startsWith(sourceRoot);
};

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

const readStdinText = async (): Promise<string> => {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  }
  return Buffer.concat(chunks).toString("utf-8");
};

const DEFAULT_CONFIG_TYPE_ERROR =
  "RuleTester.setDefaultConfig: config must be an object";

const defaultConfigInputSchema = z.custom<Record<string, unknown>>(
  (value): value is Record<string, unknown> =>
    typeof value === "object" && value != null,
  DEFAULT_CONFIG_TYPE_ERROR,
);

const resolveRealSourceRoot = (sourceRoot: string): string | undefined => {
  try {
    return realpathSync(sourceRoot);
  } catch {
    return undefined;
  }
};

const runCaptureWorker = async (): Promise<void> => {
  const rawInput = await readStdinText();
  const input = workerInputSchema.parse(JSON.parse(rawInput));
  const realSourceRoot = resolveRealSourceRoot(input.sourceRoot);
  const state: CaptureState = {
    cases: [],
    currentFilePath: "",
    currentRuleName: "",
    failures: [],
    ...(realSourceRoot != null && { realSourceRoot }),
    sourceRoot: input.sourceRoot,
  };
  let defaultRuleTesterConfig: Record<string, unknown> = { rules: {} };

  const collectorApi = {
    fixturesRootDir: input.fixturesRootDir ?? "",
    getCurrentRuleName: () => state.currentRuleName,
    getDefaultConfig: () => defaultRuleTesterConfig,
    recordRun: (
      testerConfig: unknown,
      runArguments: { readonly ruleName: string; readonly tests: unknown },
    ) => {
      recordRuleTesterRun(state, testerConfig, runArguments);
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
  Reflect.set(globalThis, Symbol.for(COLLECTOR_SYMBOL_KEY), collectorApi);
  installTestGlobals();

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
        currentRuleName: state.currentRuleName,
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
      state.currentRuleName = file.ruleName;
      state.currentFilePath = file.filePath;
      try {
        // oxlint-disable-next-line no-await-in-loop -- Capture files sequentially because state.currentRuleName tracks the active rule.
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

const isDirectExecution =
  process.argv[1] != null &&
  path.resolve(process.argv[1]) === import.meta.filename;

if (isDirectExecution) {
  await runCaptureWorker();
}
