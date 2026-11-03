import { readFileSync } from "node:fs";
import path from "node:path";
import { brotliCompressSync, gzipSync } from "node:zlib";

const PUBLIC_DIR = ".output/public";
const LANDING_HTML_PATH = path.join(PUBLIC_DIR, "index.html");
const INITIAL_JS_BUDGET_BYTES = 130_000;
const INITIAL_JS_WARN_BYTES = 125_000;
const EMPTY_COUNT = 0;
const FIRST_CAPTURE = 1;
const LEADING_SLASH = /^\//v;
const JS_REF_PATTERN = /(?:src|href)="(?<asset>\/assets\/[^"]+\.js)"/gv;
const UTF8 = "utf-8";
const FORBIDDEN_LANDING_MARKERS = [
  "QueryClient",
  "createTRPCClient",
  "createTRPCContext",
] as const;

checkLandingBundle();

function checkLandingBundle(): void {
  const html = readFileSync(LANDING_HTML_PATH, UTF8);
  const initialJsPaths = readInitialJsPaths(html);
  const fileSizes = readJsFileSizes(initialJsPaths);
  const totalGzipBytes = sumSize(fileSizes, "gzipBytes");
  const totalBrotliBytes = sumSize(fileSizes, "brotliBytes");
  const remainingGzipBytes = INITIAL_JS_BUDGET_BYTES - totalGzipBytes;
  const forbiddenHits = findForbiddenMarkers(initialJsPaths);

  printBundleReport({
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

function printBundleReport(report: {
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
    "Landing first JavaScript (unique files from index.html):",
    ...fileLines,
    `total  gzip ${String(report.totalGzipBytes)}  brotli ${String(report.totalBrotliBytes)}`,
    `budget ${String(INITIAL_JS_BUDGET_BYTES)} gzip  warn ${String(INITIAL_JS_WARN_BYTES)} gzip  remaining ${String(report.remainingGzipBytes)} gzip`,
  ];
  process.stdout.write(`${lines.join("\n")}\n`);
}

interface JsFileSize {
  brotliBytes: number;
  gzipBytes: number;
  jsPath: string;
}

function readJsFileSizes(initialJsPaths: readonly string[]): JsFileSize[] {
  return initialJsPaths.map((jsPath) => {
    const source = readFileSync(readAbsoluteJsPath(jsPath));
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

function readInitialJsPaths(pageHtml: string): string[] {
  const found = new Set<string>();
  for (const match of pageHtml.matchAll(JS_REF_PATTERN)) {
    const asset = match.groups?.["asset"] ?? match[FIRST_CAPTURE];
    if (asset != null) {
      found.add(asset);
    }
  }
  if (found.size === EMPTY_COUNT) {
    throw new Error(
      "The prerendered landing HTML has no first JavaScript files. Build the landing before this check.",
    );
  }
  return [...found];
}

function findForbiddenMarkers(initialJsPaths: readonly string[]): string[] {
  const hits = new Set<string>();
  for (const jsPath of initialJsPaths) {
    const source = readFileSync(readAbsoluteJsPath(jsPath), UTF8);
    for (const marker of FORBIDDEN_LANDING_MARKERS) {
      if (source.includes(marker)) {
        hits.add(marker);
      }
    }
  }
  return [...hits];
}

function readAbsoluteJsPath(jsPath: string): string {
  return path.join(PUBLIC_DIR, jsPath.replace(LEADING_SLASH, ""));
}
