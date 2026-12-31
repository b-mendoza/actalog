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
import { findPackageJSON } from "node:module";
import os from "node:os";
import path from "node:path";
import { text } from "node:stream/consumers";

import * as z from "zod";

import sources from "./sources.json" with { type: "json" };
import type { PluginAdapterId } from "./types.ts";

const FRONTEND_DIRECTORY = path.resolve(import.meta.dirname, "../..");
const CACHE_ROOT = path.join(
  FRONTEND_DIRECTORY,
  "node_modules/.cache/oxlint-parity",
);
const PRIVATE_STAGING_PREFIX = "oxlint-parity-source-";
const EXTRACT_TIMEOUT_MS = 120_000;
const TAR_BINARY = existsSync("/usr/bin/tar") ? "/usr/bin/tar" : "/bin/tar";

const manifestSchema = z.object({ version: z.string().trim().min(1) });
const digestSchema = z.hash("sha256");
const commitSchema = z.hash("sha1", { error: "Use a full React Hooks commit" });

export interface PreparedUpstreamSource {
  readonly cleanup: () => Promise<void>;
  readonly sourceRoot: string;
}

export interface UpstreamSourceOptions {
  readonly cacheRoot?: string;
  readonly stagingRoot?: string;
}

export const resolveSource = (id: PluginAdapterId) => {
  const { packageName, repo, sha256 } = sources[id];
  const base =
    id === "n" || id === "promise"
      ? import.meta.resolve("eslint-config-love")
      : import.meta.url;
  const manifest = findPackageJSON(packageName, base);
  if (manifest == null) {
    throw new Error(`Cannot find package.json for ${packageName}`);
  }
  const { version } = manifestSchema.parse(
    JSON.parse(readFileSync(manifest, "utf-8")),
  );
  let ref = `refs/tags/v${version}`;
  if (id === "react-hooks") {
    const hooks = sources[id];
    if (version !== hooks.version) {
      throw new Error(
        `${packageName} ${version} does not match ${hooks.version}. Update the commit, version and SHA-256 in sources.json.`,
      );
    }
    ref = commitSchema.parse(hooks.commit);
  }
  return { id, ref, repo, sha256: digestSchema.parse(sha256) };
};
export type SourceEntry = ReturnType<typeof resolveSource>;

export const tarballName = (entry: SourceEntry): string =>
  `${entry.id}-${encodeURIComponent(entry.ref)}-${entry.sha256}.tar.gz`;

const computeSha256 = (buffer: Buffer): string =>
  createHash("sha256").update(buffer).digest("hex");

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

const downloadVerifiedTarball = async (entry: SourceEntry): Promise<Buffer> => {
  const url = `https://codeload.github.com/${entry.repo}/tar.gz/${entry.ref}`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(
      `Failed to download ${entry.id} from ${url}: HTTP ${String(response.status)}`,
    );
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  verifyTarballHash(entry, buffer);
  return buffer;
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
  child.stdin.end(buffer);
  const [stderr] = await Promise.all([stderrPromise, once(child, "close")]);
  if (child.exitCode !== 0) {
    throw new Error(
      `tar extraction failed (${String(child.exitCode)}): ${stderr.trim()}`,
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
  const tarballPath = path.join(cacheRoot, "tarballs", tarballName(entry));

  const cached = await readCachedTarball(entry, tarballPath, isOffline);
  const buffer = cached ?? (await downloadVerifiedTarball(entry));

  await mkdir(stagingRoot, { recursive: true });
  const rawPrivateDirectory = await mkdtemp(
    path.join(stagingRoot, PRIVATE_STAGING_PREFIX),
  );
  let cleanupPath = rawPrivateDirectory;
  const cleanup = async (): Promise<void> => {
    await rm(cleanupPath, { force: true, recursive: true });
  };
  try {
    const privateDirectory = await realpath(rawPrivateDirectory);
    cleanupPath = privateDirectory;
    const sourceRoot = path.join(privateDirectory, "source");
    await mkdir(sourceRoot);
    await extractTarball(buffer, sourceRoot);
    if (cached == null) {
      await publishVerifiedTarball(tarballPath, buffer);
    }
    return { cleanup, sourceRoot };
  } catch (error: unknown) {
    await cleanup();
    throw error;
  }
};
