import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  open,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  onTestFinished,
} from "vitest";

import { ensureUpstreamSource } from "./sources.ts";
import type { SourceEntry } from "./types.ts";

const TARBALL_URL = "https://codeload.github.com/example/source/tar.gz";
const FIRST_SOURCE = "first source\n";
const SECOND_SOURCE = "second source\n";
const NESTED_SOURCE = "nested source\n";
const FIRST_SOURCE_FILES = [FIRST_SOURCE, NESTED_SOURCE];
const BAD_DIGEST =
  "0000000000000000000000000000000000000000000000000000000000000000";
const server = setupServer();

const createFixtureDirectory = async (): Promise<string> => {
  const directory = await mkdtemp(
    path.join(os.tmpdir(), "oxlint-parity-sources-"),
  );
  onTestFinished(async () => rm(directory, { force: true, recursive: true }));
  return directory;
};

const createArchive = async (
  directory: string,
  ref = "first",
  content = FIRST_SOURCE,
) => {
  const root = path.join(directory, ref);
  const tarballPath = path.join(directory, `${ref}.tar.gz`);
  await mkdir(path.join(root, "nested"), { recursive: true });
  await writeFile(path.join(root, "main.js"), content);
  await writeFile(path.join(root, "nested", "fixture.js"), NESTED_SOURCE);
  execFileSync("/usr/bin/tar", ["-czf", tarballPath, "-C", directory, ref]);

  const bytes = Uint8Array.from(await readFile(tarballPath));
  const entry: SourceEntry = {
    id: "eslint",
    ref,
    repo: "example/source",
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
  return { bytes, entry };
};

const readSourceFiles = async (root: string) =>
  Promise.all([
    readFile(path.join(root, "main.js"), "utf-8"),
    readFile(path.join(root, "nested", "fixture.js"), "utf-8"),
  ]);

describe("upstream source cache", () => {
  beforeAll(() => {
    server.listen({ onUnhandledFrame: "error" });
  });

  afterEach(() => {
    server.resetHandlers();
  });

  afterAll(() => {
    server.close();
  });

  it("keeps the first published source when two cold-cache runs overlap", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const cacheRoot = path.join(fixtureDirectory, "cache");
    const { bytes, entry } = await createArchive(fixtureDirectory);
    const firstRequested = Promise.withResolvers<undefined>();
    const secondRequested = Promise.withResolvers<undefined>();
    const firstResponse = Promise.withResolvers<undefined>();
    const secondResponse = Promise.withResolvers<undefined>();
    const downloads = [
      [firstRequested, firstResponse],
      [secondRequested, secondResponse],
    ] as const;
    const pendingDownloads = [...downloads];
    server.use(
      http.get(`${TARBALL_URL}/${entry.ref}`, async () => {
        const download = pendingDownloads.shift();
        if (download == null) {
          return HttpResponse.error();
        }
        const [requested, response] = download;
        requested.resolve(undefined);
        await response.promise;
        return HttpResponse.arrayBuffer(bytes.buffer);
      }),
    );

    const first = ensureUpstreamSource(entry, false, cacheRoot);
    const runs = [first];
    try {
      await Promise.race([firstRequested.promise, first]);
      const second = ensureUpstreamSource(entry, false, cacheRoot);
      runs.push(second);
      await Promise.race([secondRequested.promise, second]);
      firstResponse.resolve(undefined);
      const firstRoot = await first;
      expect(await readSourceFiles(firstRoot)).toEqual(FIRST_SOURCE_FILES);
      const sourceFile = path.join(firstRoot, "main.js");
      // An open handle prevents the file system from reusing the inode.
      const firstFile = await open(sourceFile);
      try {
        secondResponse.resolve(undefined);
        const secondRoot = await second;
        expect(secondRoot).toBe(firstRoot);
        expect(await readSourceFiles(secondRoot)).toEqual(FIRST_SOURCE_FILES);
        const publishedFile = await stat(sourceFile);
        const originalFile = await firstFile.stat();
        expect(
          publishedFile.ino,
          "the second cache miss replaced the first reader's file",
        ).toBe(originalFile.ino);
      } finally {
        await firstFile.close();
      }
    } finally {
      firstResponse.resolve(undefined);
      secondResponse.resolve(undefined);
      await Promise.allSettled(runs);
    }

    expect(new Set(await readdir(cacheRoot))).toEqual(
      new Set(["sources", "tarballs"]),
    );
    expect(await readdir(path.join(cacheRoot, "sources"))).toEqual([
      `${entry.id}-${entry.sha256}`,
    ]);
    expect(await readdir(path.join(cacheRoot, "tarballs"))).toEqual([
      `${entry.id}-${entry.sha256}.tar.gz`,
    ]);
  });

  it("reuses a complete source directory offline without its tarball", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const cacheRoot = path.join(fixtureDirectory, "cache");
    const { bytes, entry } = await createArchive(fixtureDirectory);
    server.use(
      http.get(`${TARBALL_URL}/${entry.ref}`, () =>
        HttpResponse.arrayBuffer(bytes.buffer),
      ),
    );
    const publishedRoot = await ensureUpstreamSource(entry, false, cacheRoot);
    await rm(
      path.join(cacheRoot, "tarballs", `${entry.id}-${entry.sha256}.tar.gz`),
    );
    server.use(
      http.get(`${TARBALL_URL}/${entry.ref}`, () => HttpResponse.error()),
    );

    const sourceRoot = await ensureUpstreamSource(entry, true, cacheRoot);

    expect(sourceRoot).toBe(publishedRoot);
    expect(await readSourceFiles(sourceRoot)).toEqual(FIRST_SOURCE_FILES);
  });

  it("extracts a verified cached tarball offline", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const cacheRoot = path.join(fixtureDirectory, "cache");
    const { bytes, entry } = await createArchive(fixtureDirectory);
    const tarballs = path.join(cacheRoot, "tarballs");
    await mkdir(tarballs, { recursive: true });
    await writeFile(
      path.join(tarballs, `${entry.id}-${entry.sha256}.tar.gz`),
      bytes,
    );

    const sourceRoot = await ensureUpstreamSource(entry, true, cacheRoot);

    expect(await readSourceFiles(sourceRoot)).toEqual(FIRST_SOURCE_FILES);
  });

  it("keeps separate cache entries for two digests of the same adapter", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const cacheRoot = path.join(fixtureDirectory, "cache");
    const first = await createArchive(fixtureDirectory);
    const second = await createArchive(
      fixtureDirectory,
      "second",
      SECOND_SOURCE,
    );
    server.use(
      http.get(`${TARBALL_URL}/${first.entry.ref}`, () =>
        HttpResponse.arrayBuffer(first.bytes.buffer),
      ),
      http.get(`${TARBALL_URL}/${second.entry.ref}`, () =>
        HttpResponse.arrayBuffer(second.bytes.buffer),
      ),
    );

    const firstRoot = await ensureUpstreamSource(first.entry, false, cacheRoot);
    const secondRoot = await ensureUpstreamSource(
      second.entry,
      false,
      cacheRoot,
    );

    expect(firstRoot).not.toBe(secondRoot);
    expect(await readSourceFiles(firstRoot)).toEqual(FIRST_SOURCE_FILES);
    expect(await readSourceFiles(secondRoot)).toEqual([
      SECOND_SOURCE,
      NESTED_SOURCE,
    ]);
    const tarballs = await readdir(path.join(cacheRoot, "tarballs"));
    expect(new Set(tarballs)).toEqual(
      new Set([
        `${first.entry.id}-${first.entry.sha256}.tar.gz`,
        `${second.entry.id}-${second.entry.sha256}.tar.gz`,
      ]),
    );
  });

  it("publishes nothing when a download does not match the digest", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const cacheRoot = path.join(fixtureDirectory, "cache");
    await mkdir(cacheRoot);
    const { bytes, entry } = await createArchive(fixtureDirectory);
    server.use(
      http.get(`${TARBALL_URL}/${entry.ref}`, () =>
        HttpResponse.arrayBuffer(bytes.buffer),
      ),
    );

    await expect(
      ensureUpstreamSource({ ...entry, sha256: BAD_DIGEST }, false, cacheRoot),
    ).rejects.toThrow("SHA-256 mismatch for eslint");

    expect(await readdir(cacheRoot)).toEqual([]);
  });
});
