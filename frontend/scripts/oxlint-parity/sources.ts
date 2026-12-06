import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { existsSync, readFileSync } from "node:fs";
import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";

import type { SourceEntry } from "./types.ts";
import { sourcesConfigSchema } from "./types.ts";

const FRONTEND_DIRECTORY = path.resolve(import.meta.dirname, "../..");
const SOURCES_JSON_PATH = path.join(import.meta.dirname, "sources.json");
const CACHE_ROOT = path.join(
  FRONTEND_DIRECTORY,
  "node_modules/.cache/oxlint-parity",
);
const COMPLETION_MARKER = ".parity-sha256";
const EXTRACT_TIMEOUT_MS = 120_000;

export const loadSourcesConfig = (): readonly SourceEntry[] => {
  const raw = readFileSync(SOURCES_JSON_PATH, "utf-8");
  return sourcesConfigSchema.parse(JSON.parse(raw));
};

const computeSha256 = (buffer: Buffer): string =>
  createHash("sha256").update(buffer).digest("hex");

const buildCodeloadUrl = (entry: SourceEntry): string =>
  `https://codeload.github.com/${entry.repo}/tar.gz/${entry.ref}`;

const verifyTarballHash = (entry: SourceEntry, buffer: Buffer): void => {
  const actual = computeSha256(buffer);
  if (actual !== entry.sha256) {
    throw new Error(
      `SHA-256 mismatch for ${entry.id}: expected ${entry.sha256}, got ${actual}`,
    );
  }
};

interface TarballPaths {
  readonly published: string;
  readonly staged: string;
}

const ensureVerifiedTarball = async (
  entry: SourceEntry,
  { published: tarballPath, staged: stagedTarballPath }: TarballPaths,
  isOffline: boolean,
): Promise<void> => {
  if (existsSync(tarballPath)) {
    const existing = await readFile(tarballPath);
    if (computeSha256(existing) === entry.sha256) {
      return;
    }
  }
  if (isOffline) {
    throw new Error(
      `Missing verified cached tarball for ${entry.id} in offline mode: ${tarballPath}`,
    );
  }
  const url = buildCodeloadUrl(entry);
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(
      `Failed to download ${entry.id} from ${url}: HTTP ${String(response.status)}`,
    );
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  verifyTarballHash(entry, buffer);
  await writeFile(stagedTarballPath, buffer);
  await mkdir(path.dirname(tarballPath), { recursive: true });
  await rename(stagedTarballPath, tarballPath);
};

const TAR_BINARY = existsSync("/usr/bin/tar") ? "/usr/bin/tar" : "/bin/tar";

const extractTarball = async (
  tarballPath: string,
  targetDirectory: string,
): Promise<void> => {
  const child = spawn(
    TAR_BINARY,
    ["-xzf", tarballPath, "-C", targetDirectory, "--strip-components=1"],
    {
      signal: AbortSignal.timeout(EXTRACT_TIMEOUT_MS),
      stdio: ["ignore", "ignore", "pipe"],
    },
  );
  const stderrChunks: Buffer[] = [];
  child.stderr.on("data", (chunk: Buffer) => {
    stderrChunks.push(chunk);
  });
  const closeEvents: unknown[] = await once(child, "close");
  const [exitCode] = closeEvents;
  if (exitCode === 0) {
    return;
  }
  const detail = Buffer.concat(stderrChunks).toString("utf-8").trim();
  throw new Error(`tar extraction failed (${String(exitCode)}): ${detail}`);
};

const isSourceCacheFresh = async (
  markerPath: string,
  expectedSha256: string,
): Promise<boolean> => {
  if (!existsSync(markerPath)) {
    return false;
  }
  const rawMarker = await readFile(markerPath, "utf-8");
  return rawMarker.trim() === expectedSha256;
};

const isPublishConflict = (error: unknown): boolean =>
  typeof error === "object" &&
  error != null &&
  "code" in error &&
  (error.code === "ENOTEMPTY" || error.code === "EEXIST");

export const ensureUpstreamSource = async (
  entry: SourceEntry,
  isOffline: boolean,
  cacheRoot = CACHE_ROOT,
): Promise<string> => {
  const cacheKey = `${entry.id}-${entry.sha256}`;
  const extractedDirectory = path.join(cacheRoot, "sources");
  const targetDirectory = path.join(extractedDirectory, cacheKey);
  const markerPath = path.join(targetDirectory, COMPLETION_MARKER);
  if (await isSourceCacheFresh(markerPath, entry.sha256)) {
    return targetDirectory;
  }

  await mkdir(cacheRoot, { recursive: true });
  const stagingDirectory = await mkdtemp(path.join(cacheRoot, ".staging-"));
  try {
    const tarballPath = path.join(cacheRoot, "tarballs", `${cacheKey}.tar.gz`);
    await ensureVerifiedTarball(
      entry,
      {
        published: tarballPath,
        staged: path.join(stagingDirectory, "archive.tar.gz"),
      },
      isOffline,
    );
    const stagedSource = path.join(stagingDirectory, "source");
    await mkdir(stagedSource);
    await extractTarball(tarballPath, stagedSource);
    await writeFile(
      path.join(stagedSource, COMPLETION_MARKER),
      `${entry.sha256}\n`,
      "utf-8",
    );

    await mkdir(extractedDirectory, { recursive: true });
    try {
      await rename(stagedSource, targetDirectory);
    } catch (error: unknown) {
      if (
        !isPublishConflict(error) ||
        !(await isSourceCacheFresh(markerPath, entry.sha256))
      ) {
        throw error;
      }
    }
    return targetDirectory;
  } finally {
    await rm(stagingDirectory, { force: true, recursive: true });
  }
};
