import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import {
  mkdir,
  mkdtemp,
  open,
  readdir,
  readFile,
  realpath,
  rm,
  symlink,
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

import { prepareUpstreamSource } from "./sources.ts";
import type { SourceEntry } from "./types.ts";

const TARBALL_URL = "https://codeload.github.com/example/source/tar.gz";
const TAR_BINARY = existsSync("/usr/bin/tar") ? "/usr/bin/tar" : "/bin/tar";
const FIRST_SOURCE = "first source\n";
const SECOND_SOURCE = "second source\n";
const NESTED_SOURCE = "nested source\n";
const FIRST_SOURCE_FILES = [FIRST_SOURCE, NESTED_SOURCE];
const SECOND_SOURCE_FILES = [SECOND_SOURCE, NESTED_SOURCE];
const TARBALLS_ONLY_ENTRIES = ["tarballs"];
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
  execFileSync(TAR_BINARY, ["-czf", tarballPath, "-C", directory, ref]);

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

const writeLegacyTree = async (
  cacheRoot: string,
  entry: SourceEntry,
  mainContent: string,
): Promise<string> => {
  const legacyTreeRoot = path.join(
    cacheRoot,
    "sources",
    `${entry.id}-${entry.sha256}`,
  );
  await mkdir(path.join(legacyTreeRoot, "nested"), { recursive: true });
  await writeFile(
    path.join(legacyTreeRoot, ".parity-sha256"),
    `${entry.sha256}\n`,
  );
  await writeFile(path.join(legacyTreeRoot, "main.js"), mainContent);
  await writeFile(
    path.join(legacyTreeRoot, "nested", "fixture.js"),
    NESTED_SOURCE,
  );
  return legacyTreeRoot;
};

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

  it("isolates two overlapping cold-cache runs and publishes one verified tarball", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const cacheRoot = path.join(fixtureDirectory, "cache");
    const stagingRoot = path.join(fixtureDirectory, "staging");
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

    const first = prepareUpstreamSource(entry, false, {
      cacheRoot,
      stagingRoot,
    });
    const runs = [first];
    try {
      await Promise.race([firstRequested.promise, first]);
      const second = prepareUpstreamSource(entry, false, {
        cacheRoot,
        stagingRoot,
      });
      runs.push(second);
      await Promise.race([secondRequested.promise, second]);
      firstResponse.resolve(undefined);
      const firstSource = await first;
      try {
        expect(await readSourceFiles(firstSource.sourceRoot)).toEqual(
          FIRST_SOURCE_FILES,
        );
        const firstFile = await open(
          path.join(firstSource.sourceRoot, "main.js"),
        );
        try {
          secondResponse.resolve(undefined);
          const secondSource = await second;
          try {
            expect(secondSource.sourceRoot).not.toBe(firstSource.sourceRoot);
            expect(await readSourceFiles(secondSource.sourceRoot)).toEqual(
              FIRST_SOURCE_FILES,
            );
          } finally {
            await secondSource.cleanup();
          }
          expect(await readSourceFiles(firstSource.sourceRoot)).toEqual(
            FIRST_SOURCE_FILES,
          );
        } finally {
          await firstFile.close();
        }
      } finally {
        await firstSource.cleanup();
      }
    } finally {
      firstResponse.resolve(undefined);
      secondResponse.resolve(undefined);
      const settled = await Promise.allSettled(runs);
      await Promise.all(
        settled.map(async (result) => {
          if (result.status === "fulfilled") {
            await result.value.cleanup();
          }
        }),
      );
    }

    expect(await readdir(cacheRoot)).toEqual(TARBALLS_ONLY_ENTRIES);
    const cachedTarballName = `${entry.id}-${entry.sha256}.tar.gz`;
    expect(await readdir(path.join(cacheRoot, "tarballs"))).toEqual([
      cachedTarballName,
    ]);
    const cachedTarballPath = path.join(
      cacheRoot,
      "tarballs",
      cachedTarballName,
    );
    const cachedTarballBytes = await readFile(cachedTarballPath);
    expect(Uint8Array.from(cachedTarballBytes)).toEqual(bytes);
    expect(await readdir(stagingRoot)).toEqual([]);
  });

  it("ignores an altered old extracted tree whose marker matches and extracts verified archive bytes offline", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const cacheRoot = path.join(fixtureDirectory, "cache");
    const stagingRoot = path.join(fixtureDirectory, "staging");
    const { bytes, entry } = await createArchive(fixtureDirectory);
    const tarballs = path.join(cacheRoot, "tarballs");
    await mkdir(tarballs, { recursive: true });
    await writeFile(
      path.join(tarballs, `${entry.id}-${entry.sha256}.tar.gz`),
      bytes,
    );
    const legacyTreeRoot = await writeLegacyTree(
      cacheRoot,
      entry,
      "tampered source\n",
    );

    const prepared = await prepareUpstreamSource(entry, true, {
      cacheRoot,
      stagingRoot,
    });
    const privateDirectory = path.dirname(prepared.sourceRoot);
    try {
      expect(prepared.sourceRoot).not.toBe(legacyTreeRoot);
      expect(await readSourceFiles(prepared.sourceRoot)).toEqual(
        FIRST_SOURCE_FILES,
      );
    } finally {
      await prepared.cleanup();
    }

    expect(existsSync(privateDirectory)).toBe(false);
    expect(await readdir(stagingRoot)).toEqual([]);
  });

  it("rejects offline when only an old extracted tree exists without its tarball", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const cacheRoot = path.join(fixtureDirectory, "cache");
    const stagingRoot = path.join(fixtureDirectory, "staging");
    await mkdir(stagingRoot);
    const { entry } = await createArchive(fixtureDirectory);
    await writeLegacyTree(cacheRoot, entry, FIRST_SOURCE);

    await expect(
      prepareUpstreamSource(entry, true, { cacheRoot, stagingRoot }),
    ).rejects.toThrow("Missing verified cached tarball");

    expect(await readdir(stagingRoot)).toEqual([]);
  });

  it("rejects offline when the cached tarball is corrupt even if an old extracted tree matches the marker", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const cacheRoot = path.join(fixtureDirectory, "cache");
    const stagingRoot = path.join(fixtureDirectory, "staging");
    await mkdir(stagingRoot);
    const { entry } = await createArchive(fixtureDirectory);
    await writeLegacyTree(cacheRoot, entry, FIRST_SOURCE);
    const tarballs = path.join(cacheRoot, "tarballs");
    await mkdir(tarballs, { recursive: true });
    await writeFile(
      path.join(tarballs, `${entry.id}-${entry.sha256}.tar.gz`),
      "corrupt archive bytes",
    );

    await expect(
      prepareUpstreamSource(entry, true, { cacheRoot, stagingRoot }),
    ).rejects.toThrow("Corrupt cached tarball");

    expect(await readdir(stagingRoot)).toEqual([]);
  });

  it("extracts a verified cached tarball offline into a canonical private directory", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const cacheRoot = path.join(fixtureDirectory, "cache");
    const realStagingRoot = path.join(fixtureDirectory, "real-staging");
    const linkedStagingRoot = path.join(fixtureDirectory, "linked-staging");
    await mkdir(realStagingRoot);
    await symlink(realStagingRoot, linkedStagingRoot);

    const { bytes, entry } = await createArchive(fixtureDirectory);
    const tarballs = path.join(cacheRoot, "tarballs");
    await mkdir(tarballs, { recursive: true });
    await writeFile(
      path.join(tarballs, `${entry.id}-${entry.sha256}.tar.gz`),
      bytes,
    );

    const prepared = await prepareUpstreamSource(entry, true, {
      cacheRoot,
      stagingRoot: linkedStagingRoot,
    });
    const privateDirectory = path.dirname(prepared.sourceRoot);
    try {
      expect(prepared.sourceRoot).toBe(await realpath(prepared.sourceRoot));
      expect(
        prepared.sourceRoot.startsWith(await realpath(realStagingRoot)),
      ).toBe(true);
      expect(existsSync(path.join(privateDirectory, "archive.tar.gz"))).toBe(
        false,
      );
      expect(await readSourceFiles(prepared.sourceRoot)).toEqual(
        FIRST_SOURCE_FILES,
      );
      expect(await readdir(cacheRoot)).toEqual(TARBALLS_ONLY_ENTRIES);
    } finally {
      await prepared.cleanup();
    }

    expect(existsSync(privateDirectory)).toBe(false);
    expect(await readdir(realStagingRoot)).toEqual([]);
  });

  it("keeps separate cached archives for two digests of the same adapter", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const cacheRoot = path.join(fixtureDirectory, "cache");
    const stagingRoot = path.join(fixtureDirectory, "staging");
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

    const firstSource = await prepareUpstreamSource(first.entry, false, {
      cacheRoot,
      stagingRoot,
    });
    try {
      const secondSource = await prepareUpstreamSource(second.entry, false, {
        cacheRoot,
        stagingRoot,
      });
      try {
        expect(firstSource.sourceRoot).not.toBe(secondSource.sourceRoot);
        expect(await readSourceFiles(firstSource.sourceRoot)).toEqual(
          FIRST_SOURCE_FILES,
        );
        expect(await readSourceFiles(secondSource.sourceRoot)).toEqual(
          SECOND_SOURCE_FILES,
        );
      } finally {
        await secondSource.cleanup();
      }
    } finally {
      await firstSource.cleanup();
    }

    const tarballs = await readdir(path.join(cacheRoot, "tarballs"));
    expect(new Set(tarballs)).toEqual(
      new Set([
        `${first.entry.id}-${first.entry.sha256}.tar.gz`,
        `${second.entry.id}-${second.entry.sha256}.tar.gz`,
      ]),
    );
    expect(await readdir(stagingRoot)).toEqual([]);
  });

  it("publishes nothing and leaves no staging when a download does not match the digest", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const cacheRoot = path.join(fixtureDirectory, "cache");
    const stagingRoot = path.join(fixtureDirectory, "staging");
    await mkdir(cacheRoot);
    await mkdir(stagingRoot);
    const { bytes, entry } = await createArchive(fixtureDirectory);
    server.use(
      http.get(`${TARBALL_URL}/${entry.ref}`, () =>
        HttpResponse.arrayBuffer(bytes.buffer),
      ),
    );

    await expect(
      prepareUpstreamSource({ ...entry, sha256: BAD_DIGEST }, false, {
        cacheRoot,
        stagingRoot,
      }),
    ).rejects.toThrow("SHA-256 mismatch for eslint");

    expect(await readdir(cacheRoot)).toEqual([]);
    expect(await readdir(stagingRoot)).toEqual([]);
  });

  it("removes private staging and publishes nothing when archive extraction fails", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const cacheRoot = path.join(fixtureDirectory, "cache");
    const stagingRoot = path.join(fixtureDirectory, "staging");
    await mkdir(cacheRoot);
    await mkdir(stagingRoot);
    const invalidArchiveBytes = Buffer.from("not a valid gzip tarball");
    const entry: SourceEntry = {
      id: "eslint",
      ref: "broken",
      repo: "example/source",
      sha256: createHash("sha256").update(invalidArchiveBytes).digest("hex"),
    };
    server.use(
      http.get(`${TARBALL_URL}/${entry.ref}`, () =>
        HttpResponse.arrayBuffer(Uint8Array.from(invalidArchiveBytes).buffer),
      ),
    );

    await expect(
      prepareUpstreamSource(entry, false, { cacheRoot, stagingRoot }),
    ).rejects.toThrow("tar extraction failed");

    expect(await readdir(cacheRoot)).toEqual([]);
    expect(await readdir(stagingRoot)).toEqual([]);
  });

  it("re-downloads and atomically replaces a corrupt cached tarball in online mode", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const cacheRoot = path.join(fixtureDirectory, "cache");
    const stagingRoot = path.join(fixtureDirectory, "staging");
    const { bytes, entry } = await createArchive(fixtureDirectory);
    const tarballPath = path.join(
      cacheRoot,
      "tarballs",
      `${entry.id}-${entry.sha256}.tar.gz`,
    );
    await mkdir(path.dirname(tarballPath), { recursive: true });
    await writeFile(tarballPath, "corrupt archive bytes");
    server.use(
      http.get(`${TARBALL_URL}/${entry.ref}`, () =>
        HttpResponse.arrayBuffer(bytes.buffer),
      ),
    );

    const prepared = await prepareUpstreamSource(entry, false, {
      cacheRoot,
      stagingRoot,
    });
    try {
      expect(await readSourceFiles(prepared.sourceRoot)).toEqual(
        FIRST_SOURCE_FILES,
      );
    } finally {
      await prepared.cleanup();
    }

    expect(Uint8Array.from(await readFile(tarballPath))).toEqual(bytes);
    expect(await readdir(path.dirname(tarballPath))).toEqual([
      `${entry.id}-${entry.sha256}.tar.gz`,
    ]);
    expect(await readdir(stagingRoot)).toEqual([]);
  });
});
