import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { brotliCompressSync, gzipSync } from "node:zlib";

import type { Nitro } from "nitro/types";
import * as z from "zod";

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

export async function checkLandingBundle(nitro: Nitro): Promise<void> {
  const { dir, publicDir, serverDir } = nitro.options.output;
  const manifest = await readStartManifest(serverDir);
  const initialJsPaths = readInitialJsPaths(manifest, serverDir);
  let totalGzipBytes = 0;
  let totalBrotliBytes = 0;
  const forbiddenHits = new Set<string>();
  const lines = [
    `Landing first JavaScript (unique files that the SSR HTML of / loads, from ${path.relative(process.cwd(), dir)}, Nitro preset ${nitro.options.preset}):`,
  ];
  for (const jsPath of initialJsPaths) {
    const absoluteJsPath = path.join(
      publicDir,
      jsPath.replace(LEADING_SLASH, ""),
    );
    if (!existsSync(absoluteJsPath)) {
      throw new Error(
        `The TanStack Start manifest lists ${jsPath}, but ${absoluteJsPath} does not exist. Run pnpm run build again so the server and the public output come from the same build.`,
      );
    }
    const source = readFileSync(absoluteJsPath);
    const gzipBytes = gzipSync(source).byteLength;
    const brotliBytes = brotliCompressSync(source).byteLength;
    totalGzipBytes += gzipBytes;
    totalBrotliBytes += brotliBytes;
    lines.push(
      `${jsPath}  gzip ${String(gzipBytes)}  brotli ${String(brotliBytes)}`,
    );
    const text = source.toString(UTF8);
    const markers = FORBIDDEN_LANDING_MARKERS.filter((marker) =>
      text.includes(marker),
    );
    for (const marker of markers) {
      forbiddenHits.add(marker);
    }
  }
  const remainingGzipBytes = INITIAL_JS_BUDGET_BYTES - totalGzipBytes;
  lines.push(
    `total  gzip ${String(totalGzipBytes)}  brotli ${String(totalBrotliBytes)}`,
    `budget ${String(INITIAL_JS_BUDGET_BYTES)} gzip  warn ${String(INITIAL_JS_WARN_BYTES)} gzip  remaining ${String(remainingGzipBytes)} gzip`,
  );
  process.stdout.write(`${lines.join("\n")}\n`);

  if (forbiddenHits.size > EMPTY_COUNT) {
    throw new Error(
      `The landing first JavaScript still includes ${[...forbiddenHits].join(", ")}. Remove tRPC and TanStack Query from the landing client.`,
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

async function readStartManifest(
  serverDirectory: string,
): Promise<StartManifest> {
  const manifestFiles = readdirSync(serverDirectory).filter(
    (fileName) =>
      fileName.startsWith(START_MANIFEST_FILE_PREFIX) &&
      fileName.endsWith(START_MANIFEST_FILE_SUFFIX),
  );
  const [manifestFile] = manifestFiles;
  if (manifestFile == null || manifestFiles.length !== SINGLE_COUNT) {
    throw new Error(
      `The check found ${String(manifestFiles.length)} TanStack Start manifest files named ${START_MANIFEST_FILE_PREFIX}*${START_MANIFEST_FILE_SUFFIX} in ${serverDirectory}. It needs exactly one. Run pnpm run build again. If TanStack Start renamed this file, update START_MANIFEST_FILE_PREFIX in scripts/check-landing-bundle.ts.`,
    );
  }
  const manifestUrl = pathToFileURL(
    path.resolve(serverDirectory, manifestFile),
  ).href;
  // eslint-disable-next-line no-unsanitized/method -- The URL names a file that readdirSync found in the local build output. No user input reaches it.
  const manifestModuleValue: unknown = await import(manifestUrl);
  const manifestModule = startManifestModuleSchema.parse(manifestModuleValue);
  return startManifestSchema.parse(manifestModule.tsrStartManifest());
}

function readInitialJsPaths(
  manifest: StartManifest,
  serverDirectory: string,
): Set<string> {
  const paths = LANDING_ROUTE_IDS.flatMap((routeId) => {
    const route = manifest.routes[routeId];
    if (route == null) {
      throw new Error(
        `The TanStack Start manifest in ${serverDirectory} has no route ${routeId}. Update LANDING_ROUTE_IDS in scripts/check-landing-bundle.ts to the route IDs that render /.`,
      );
    }
    const scripts = route.scripts ?? [];
    return [
      ...(route.preloads ?? []),
      ...scripts.flatMap((script) => script.attrs?.src ?? []),
    ];
  });
  const initialJsPaths = new Set(
    paths.filter((assetPath) => INITIAL_JS_ASSET_PATTERN.test(assetPath)),
  );
  if (initialJsPaths.size === EMPTY_COUNT) {
    throw new Error(
      `The TanStack Start manifest in ${serverDirectory} lists no first JavaScript files for /. Build the landing before this check.`,
    );
  }
  return initialJsPaths;
}
