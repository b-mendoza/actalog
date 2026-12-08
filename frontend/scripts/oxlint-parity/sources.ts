import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { existsSync, readFileSync } from "node:fs";
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { text } from "node:stream/consumers";

import type { SourceEntry } from "./types.ts";
import { sourcesConfigSchema } from "./types.ts";

const FRONTEND_DIRECTORY = path.resolve(import.meta.dirname, "../..");
const SOURCES_JSON_PATH = path.join(import.meta.dirname, "sources.json");
const CACHE_ROOT = path.join(
  FRONTEND_DIRECTORY,
  "node_modules/.cache/oxlint-parity",
);
const PRIVATE_STAGING_PREFIX = "oxlint-parity-source-";
const EXTRACT_TIMEOUT_MS = 120_000;
const TAR_BINARY = existsSync("/usr/bin/tar") ? "/usr/bin/tar" : "/bin/tar";

export interface PreparedUpstreamSource {
  readonly cleanup: () => Promise<void>;
  readonly sourceRoot: string;
}

export interface UpstreamSourceOptions {
  readonly cacheRoot?: string;
  readonly stagingRoot?: string;
}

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

const isMissingFileError = (error: unknown): boolean =>
  typeof error === "object" &&
  error != null &&
  "code" in error &&
  error.code === "ENOENT";

interface VerifiedTarball {
  readonly buffer: Buffer;
  readonly fromCache: boolean;
}

const readCachedTarball = async (
  entry: SourceEntry,
  tarballPath: string,
  isOffline: boolean,
): Promise<Buffer | null> => {
  try {
    const existing = await readFile(tarballPath);
    const actual = computeSha256(existing);
    if (actual === entry.sha256) {
      return existing;
    }
    if (isOffline) {
      throw new Error(
        `Corrupt cached tarball for ${entry.id} in offline mode: expected SHA-256 ${entry.sha256}, got ${actual} (${tarballPath})`,
      );
    }
    return null;
  } catch (error: unknown) {
    if (isMissingFileError(error)) {
      if (isOffline) {
        throw new Error(
          `Missing verified cached tarball for ${entry.id} in offline mode: ${tarballPath}`,
          { cause: error },
        );
      }
      return null;
    }
    throw error;
  }
};

const loadVerifiedTarball = async (
  entry: SourceEntry,
  tarballPath: string,
  isOffline: boolean,
): Promise<VerifiedTarball> => {
  const cached = await readCachedTarball(entry, tarballPath, isOffline);
  if (cached != null) {
    return { buffer: cached, fromCache: true };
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
  return { buffer, fromCache: false };
};

const publishVerifiedTarball = async (
  tarballPath: string,
  buffer: Buffer,
): Promise<void> => {
  const tarballsDirectory = path.dirname(tarballPath);
  await mkdir(tarballsDirectory, { recursive: true });
  const publishDirectory = await mkdtemp(
    path.join(tarballsDirectory, ".publish-"),
  );
  try {
    const stagedTarballPath = path.join(publishDirectory, "archive.tar.gz");
    await writeFile(stagedTarballPath, buffer);
    await rename(stagedTarballPath, tarballPath);
  } finally {
    await rm(publishDirectory, { force: true, recursive: true });
  }
};

const extractTarball = async (
  buffer: Buffer,
  targetDirectory: string,
): Promise<void> => {
  const child = spawn(
    TAR_BINARY,
    ["-xzf", "-", "-C", targetDirectory, "--strip-components=1"],
    {
      signal: AbortSignal.timeout(EXTRACT_TIMEOUT_MS),
      stdio: ["pipe", "ignore", "pipe"],
    },
  );
  const stdinErrors: Error[] = [];
  child.stdin.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code !== "EPIPE" && error.code !== "ERR_STREAM_DESTROYED") {
      stdinErrors.push(error);
    }
  });
  const stderrPromise = text(child.stderr);
  const waitClose = async (): Promise<unknown[]> => once(child, "close");
  child.stdin.end(buffer);
  const [stderr, closeEvents] = await Promise.all([stderrPromise, waitClose()]);
  const [exitCode] = closeEvents;
  if (exitCode !== 0) {
    throw new Error(
      `tar extraction failed (${String(exitCode)}): ${stderr.trim()}`,
    );
  }
  const [firstStdinError] = stdinErrors;
  if (firstStdinError != null) {
    throw firstStdinError;
  }
};

export const prepareUpstreamSource = async (
  entry: SourceEntry,
  isOffline: boolean,
  options: UpstreamSourceOptions = {},
): Promise<PreparedUpstreamSource> => {
  const cacheRoot = options.cacheRoot ?? CACHE_ROOT;
  const stagingRoot = options.stagingRoot ?? os.tmpdir();
  const cacheKey = `${entry.id}-${entry.sha256}`;
  const tarballPath = path.join(cacheRoot, "tarballs", `${cacheKey}.tar.gz`);

  const { buffer, fromCache } = await loadVerifiedTarball(
    entry,
    tarballPath,
    isOffline,
  );

  await mkdir(stagingRoot, { recursive: true });
  const rawPrivateDirectory = await mkdtemp(
    path.join(stagingRoot, PRIVATE_STAGING_PREFIX),
  );
  let cleanupPath = rawPrivateDirectory;
  const cleanup = async (): Promise<void> => {
    await rm(cleanupPath, { force: true, recursive: true });
  };
  let didHandOff = false;
  try {
    const privateDirectory = await realpath(rawPrivateDirectory);
    cleanupPath = privateDirectory;
    const sourceRoot = path.join(privateDirectory, "source");
    await mkdir(sourceRoot);
    await extractTarball(buffer, sourceRoot);
    if (!fromCache) {
      await publishVerifiedTarball(tarballPath, buffer);
    }
    didHandOff = true;
    return { cleanup, sourceRoot };
  } finally {
    if (!didHandOff) {
      await cleanup();
    }
  }
};
