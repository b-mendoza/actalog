import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { brotliCompressSync, gzipSync } from "node:zlib";

import * as z from "zod";

// Nitro writes the default node-server output to .output and the Vercel
// preset output (selected when VERCEL=1) to .vercel/output.
const NITRO_OUTPUT_DIRS = [".output", ".vercel/output"] as const;
const NITRO_BUILD_INFO_FILE = "nitro.json";
const START_MANIFEST_FILE_PREFIX = "_tanstack-start-manifest_v-";
const START_MANIFEST_FILE_SUFFIX = ".mjs";
// The SSR HTML of / loads the assets of the root route and the index route.
const LANDING_ROUTE_IDS = ["__root__", "/"] as const;
const INITIAL_JS_BUDGET_BYTES = 130_000;
const INITIAL_JS_WARN_BYTES = 125_000;
const EMPTY_COUNT = 0;
const SINGLE_COUNT = 1;
const LEADING_SLASH = /^\//v;
const INITIAL_JS_ASSET_PATTERN = /^\/assets\/[^\/]+\.js$/v;
const UTF8 = "utf-8";
const FORBIDDEN_LANDING_MARKERS = [
  "QueryClient",
  "createTRPCClient",
  "createTRPCContext",
] as const;

const nitroBuildInfoSchema = z.object({
  date: z.iso.datetime(),
  preset: z.string().trim().nonempty(),
  publicDir: z.string().trim().nonempty(),
  serverEntry: z.string().trim().nonempty(),
});

const startManifestModuleSchema = z.object({
  tsrStartManifest: z.custom<() => unknown>(
    (value) => typeof value === "function",
    {
      error:
        "The TanStack Start manifest module does not export a tsrStartManifest function. Update scripts/check-landing-bundle.ts to read the manifest export of the installed TanStack Start version.",
    },
  ),
});

const startManifestScriptAttributesSchema = z.object({
  src: z.string().trim().optional(),
});

const startManifestScriptSchema = z.object({
  attrs: startManifestScriptAttributesSchema.optional(),
});

const startManifestRouteSchema = z.object({
  preloads: z.array(z.string().trim()).optional(),
  scripts: z.array(startManifestScriptSchema).optional(),
});

const startManifestSchema = z.object({
  routes: z.record(z.string().nonempty(), startManifestRouteSchema),
});

type StartManifest = z.output<typeof startManifestSchema>;

interface NitroBuildOutput {
  outputDirectory: string;
  preset: string;
  publicDirectory: string;
  serverDirectory: string;
}

interface JsFileSize {
  brotliBytes: number;
  gzipBytes: number;
  jsPath: string;
}

await checkLandingBundle();

async function checkLandingBundle(): Promise<void> {
  const buildOutput = readLatestNitroBuildOutput();
  const manifest = await readStartManifest(buildOutput);
  const initialJsPaths = readInitialJsPaths(buildOutput, manifest);
  const fileSizes = readJsFileSizes(buildOutput, initialJsPaths);
  const totalGzipBytes = sumSize(fileSizes, "gzipBytes");
  const totalBrotliBytes = sumSize(fileSizes, "brotliBytes");
  const remainingGzipBytes = INITIAL_JS_BUDGET_BYTES - totalGzipBytes;
  const forbiddenHits = findForbiddenMarkers(buildOutput, initialJsPaths);

  printBundleReport({
    buildOutput,
    fileSizes,
    remainingGzipBytes,
    totalBrotliBytes,
    totalGzipBytes,
  });

  if (forbiddenHits.length > EMPTY_COUNT) {
    throw new Error(
      `The landing first JavaScript still includes ${forbiddenHits.join(", ")}. Remove tRPC and TanStack Query from the landing client.`,
    );
  }

  if (totalGzipBytes > INITIAL_JS_BUDGET_BYTES) {
    throw new Error(
      `The landing first JavaScript is ${String(totalGzipBytes)} gzip bytes. Keep it at or under ${String(INITIAL_JS_BUDGET_BYTES)} gzip bytes.`,
    );
  }

  if (totalGzipBytes > INITIAL_JS_WARN_BYTES) {
    process.stderr.write(
      `The landing first JavaScript is ${String(totalGzipBytes)} gzip bytes. The warn line is ${String(INITIAL_JS_WARN_BYTES)}. The fail line is ${String(INITIAL_JS_BUDGET_BYTES)}. Remaining margin: ${String(remainingGzipBytes)} gzip bytes.\n`,
    );
  }
}

function readLatestNitroBuildOutput(): NitroBuildOutput {
  let latest: { builtAt: number; output: NitroBuildOutput } | null = null;
  for (const outputDirectory of NITRO_OUTPUT_DIRS) {
    const buildInfoPath = path.join(outputDirectory, NITRO_BUILD_INFO_FILE);
    if (!existsSync(buildInfoPath)) {
      continue;
    }
    const buildInfoValue: unknown = JSON.parse(
      readFileSync(buildInfoPath, UTF8),
    );
    const buildInfo = nitroBuildInfoSchema.parse(buildInfoValue);
    const builtAt = Date.parse(buildInfo.date);
    if (latest == null || builtAt > latest.builtAt) {
      latest = {
        builtAt,
        output: {
          outputDirectory,
          preset: buildInfo.preset,
          publicDirectory: path.join(outputDirectory, buildInfo.publicDir),
          serverDirectory: path.join(
            outputDirectory,
            path.dirname(buildInfo.serverEntry),
          ),
        },
      };
    }
  }
  if (latest == null) {
    throw new Error(
      `No Nitro build output was found. The check reads ${NITRO_OUTPUT_DIRS.map((outputDirectory) => path.join(outputDirectory, NITRO_BUILD_INFO_FILE)).join(" or ")}. Run pnpm run build before pnpm run check:bundle.`,
    );
  }
  return latest.output;
}

async function readStartManifest(
  buildOutput: NitroBuildOutput,
): Promise<StartManifest> {
  const manifestFiles = readdirSync(buildOutput.serverDirectory).filter(
    (fileName) =>
      fileName.startsWith(START_MANIFEST_FILE_PREFIX) &&
      fileName.endsWith(START_MANIFEST_FILE_SUFFIX),
  );
  const [manifestFile] = manifestFiles;
  if (manifestFile == null || manifestFiles.length !== SINGLE_COUNT) {
    throw new Error(
      `The check found ${String(manifestFiles.length)} TanStack Start manifest files named ${START_MANIFEST_FILE_PREFIX}*${START_MANIFEST_FILE_SUFFIX} in ${buildOutput.serverDirectory}. It needs exactly one. Run pnpm run build again. If TanStack Start renamed this file, update START_MANIFEST_FILE_PREFIX in scripts/check-landing-bundle.ts.`,
    );
  }
  const manifestUrl = pathToFileURL(
    path.resolve(buildOutput.serverDirectory, manifestFile),
  ).href;
  // eslint-disable-next-line no-unsanitized/method -- The URL names a file that readdirSync found in the local build output. No user input reaches it.
  const manifestModuleValue: unknown = await import(manifestUrl);
  const manifestModule = startManifestModuleSchema.parse(manifestModuleValue);
  const manifestValue = manifestModule.tsrStartManifest();
  return startManifestSchema.parse(manifestValue);
}

function readInitialJsPaths(
  buildOutput: NitroBuildOutput,
  manifest: StartManifest,
): string[] {
  const found = new Set<string>();
  for (const routeId of LANDING_ROUTE_IDS) {
    const route = manifest.routes[routeId];
    if (route == null) {
      throw new Error(
        `The TanStack Start manifest in ${buildOutput.serverDirectory} has no route ${routeId}. Update LANDING_ROUTE_IDS in scripts/check-landing-bundle.ts to the route IDs that render /.`,
      );
    }
    const routeJsPaths = readRouteAssetPaths(route).filter((assetPath) =>
      INITIAL_JS_ASSET_PATTERN.test(assetPath),
    );
    for (const jsPath of routeJsPaths) {
      found.add(jsPath);
    }
  }
  if (found.size === EMPTY_COUNT) {
    throw new Error(
      `The TanStack Start manifest in ${buildOutput.serverDirectory} lists no first JavaScript files for /. Build the landing before this check.`,
    );
  }
  return [...found];
}

function readRouteAssetPaths(route: StartManifest["routes"][string]): string[] {
  const scriptSources: string[] = [];
  const scripts = route.scripts ?? [];
  for (const script of scripts) {
    const source = script.attrs?.src;
    if (source != null) {
      scriptSources.push(source);
    }
  }
  return [...(route.preloads ?? []), ...scriptSources];
}

function printBundleReport(report: {
  buildOutput: NitroBuildOutput;
  fileSizes: readonly JsFileSize[];
  remainingGzipBytes: number;
  totalBrotliBytes: number;
  totalGzipBytes: number;
}): void {
  const fileLines = report.fileSizes.map(
    (file) =>
      `${file.jsPath}  gzip ${String(file.gzipBytes)}  brotli ${String(file.brotliBytes)}`,
  );
  const lines = [
    `Landing first JavaScript (unique files that the SSR HTML of / loads, from ${report.buildOutput.outputDirectory}, Nitro preset ${report.buildOutput.preset}):`,
    ...fileLines,
    `total  gzip ${String(report.totalGzipBytes)}  brotli ${String(report.totalBrotliBytes)}`,
    `budget ${String(INITIAL_JS_BUDGET_BYTES)} gzip  warn ${String(INITIAL_JS_WARN_BYTES)} gzip  remaining ${String(report.remainingGzipBytes)} gzip`,
  ];
  process.stdout.write(`${lines.join("\n")}\n`);
}

function readJsFileSizes(
  buildOutput: NitroBuildOutput,
  initialJsPaths: readonly string[],
): JsFileSize[] {
  return initialJsPaths.map((jsPath) => {
    const source = readFileSync(readAbsoluteJsPath(buildOutput, jsPath));
    return {
      brotliBytes: brotliCompressSync(source).byteLength,
      gzipBytes: gzipSync(source).byteLength,
      jsPath,
    };
  });
}

function sumSize(
  fileSizes: readonly JsFileSize[],
  key: "brotliBytes" | "gzipBytes",
): number {
  let total = 0;
  for (const file of fileSizes) {
    total += file[key];
  }
  return total;
}

function findForbiddenMarkers(
  buildOutput: NitroBuildOutput,
  initialJsPaths: readonly string[],
): string[] {
  const hits = new Set<string>();
  for (const jsPath of initialJsPaths) {
    const source = readFileSync(readAbsoluteJsPath(buildOutput, jsPath), UTF8);
    for (const marker of FORBIDDEN_LANDING_MARKERS) {
      if (source.includes(marker)) {
        hits.add(marker);
      }
    }
  }
  return [...hits];
}

function readAbsoluteJsPath(
  buildOutput: NitroBuildOutput,
  jsPath: string,
): string {
  const absoluteJsPath = path.join(
    buildOutput.publicDirectory,
    jsPath.replace(LEADING_SLASH, ""),
  );
  if (!existsSync(absoluteJsPath)) {
    throw new Error(
      `The TanStack Start manifest lists ${jsPath}, but ${absoluteJsPath} does not exist. Run pnpm run build again so the server and the public output come from the same build.`,
    );
  }
  return absoluteJsPath;
}
