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
import * as z from "zod";

import { PLUGIN_ADAPTERS } from "./adapters.ts";
import sources from "./sources.json" with { type: "json" };
import type { SourceEntry } from "./sources.ts";
import { prepareUpstreamSource, tarballName } from "./sources.ts";

const manifestSchema = z.object({ version: z.string().trim() });

const TARBALL_URL = "https://codeload.github.com/example/source/tar.gz";
const TAR_BINARY = existsSync("/usr/bin/tar") ? "/usr/bin/tar" : "/bin/tar";
const FIRST_SOURCE = "first source\n";
const SECOND_SOURCE = "second source\n";
const NESTED_SOURCE = "nested source\n";
const FIRST_SOURCE_FILES = [FIRST_SOURCE, NESTED_SOURCE];
const SECOND_SOURCE_FILES = [SECOND_SOURCE, NESTED_SOURCE];
const OVERLAPPING_REQUEST_COUNT = 2;
const INVALID_ARCHIVE_REPEAT_COUNT = 16_384;
const SERVICE_UNAVAILABLE_STATUS = 503;
const CORRUPT_ARCHIVE_BYTES = "corrupt archive bytes";
const TARBALLS_ONLY_ENTRIES = ["tarballs"];
const BAD_DIGEST =
  "0000000000000000000000000000000000000000000000000000000000000000";
const OFFLINE_REJECTION_CASES = [
  [
    "rejects offline when only an old extracted tree exists without its tarball",
    { expectedError: "Missing verified cached tarball", tarballContent: null },
  ],
  [
    "rejects offline when the cached tarball is corrupt even if an old extracted tree matches the marker",
    {
      expectedError: "Corrupt cached tarball",
      tarballContent: CORRUPT_ARCHIVE_BYTES,
    },
  ],
] as const;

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

  it("selects the installed tags and the React Hooks commit in adapter order", async () => {
    expect(PLUGIN_ADAPTERS.map(({ id }) => id)).toEqual(Object.keys(sources));
    const modules = path.resolve(import.meta.dirname, "../../node_modules");
    const love = path.dirname(
      await realpath(path.join(modules, "eslint-config-love")),
    );
    await Promise.all(
      PLUGIN_ADAPTERS.map(async ({ id, ref }) => {
        const base = id === "n" || id === "promise" ? love : modules;
        const manifest = path.join(
          base,
          sources[id].packageName,
          "package.json",
        );
        const { version } = manifestSchema.parse(
          JSON.parse(await readFile(manifest, "utf-8")),
        );
        expect(ref).toBe(
          id === "react-hooks" ? sources[id].commit : `refs/tags/v${version}`,
        );
      }),
    );
  });

  it("isolates overlapping cold loads and publishes one verified archive", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const cacheRoot = path.join(fixtureDirectory, "cache");
    const stagingRoot = path.join(fixtureDirectory, "staging");
    const { bytes, entry } = await createArchive(fixtureDirectory);
    const bothStarted = Promise.withResolvers<undefined>();
    const releaseDownloads = Promise.withResolvers<undefined>();
    let inFlight = 0;
    server.use(
      http.get(`${TARBALL_URL}/${entry.ref}`, async () => {
        inFlight += 1;
        if (inFlight === OVERLAPPING_REQUEST_COUNT) {
          bothStarted.resolve(undefined);
        }
        await releaseDownloads.promise;
        return HttpResponse.arrayBuffer(bytes.buffer);
      }),
    );

    const first = prepareUpstreamSource(entry, false, {
      cacheRoot,
      stagingRoot,
    });
    const second = prepareUpstreamSource(entry, false, {
      cacheRoot,
      stagingRoot,
    });
    try {
      await Promise.race([bothStarted.promise, first, second]);
      releaseDownloads.resolve(undefined);
      const [firstSource, secondSource] = await Promise.all([first, second]);
      expect(secondSource.sourceRoot).not.toBe(firstSource.sourceRoot);
      expect(await readSourceFiles(firstSource.sourceRoot)).toEqual(
        FIRST_SOURCE_FILES,
      );
      expect(await readSourceFiles(secondSource.sourceRoot)).toEqual(
        FIRST_SOURCE_FILES,
      );
      await secondSource.cleanup();
      expect(await readSourceFiles(firstSource.sourceRoot)).toEqual(
        FIRST_SOURCE_FILES,
      );
    } finally {
      releaseDownloads.resolve(undefined);
      const settled = await Promise.allSettled([first, second]);
      await Promise.all(
        settled
          .filter((result) => result.status === "fulfilled")
          .map(async (result) => result.value.cleanup()),
      );
    }

    expect(await readdir(cacheRoot)).toEqual(TARBALLS_ONLY_ENTRIES);
    const cachedTarballName = tarballName(entry);
    expect(await readdir(path.join(cacheRoot, "tarballs"))).toEqual([
      cachedTarballName,
    ]);
    const cachedTarballBytes = await readFile(
      path.join(cacheRoot, "tarballs", cachedTarballName),
    );
    expect(Uint8Array.from(cachedTarballBytes)).toEqual(bytes);
    expect(await readdir(stagingRoot)).toEqual([]);
  });

  it.each(OFFLINE_REJECTION_CASES)(
    "%s",
    async (_title, { expectedError, tarballContent }) => {
      const fixtureDirectory = await createFixtureDirectory();
      const cacheRoot = path.join(fixtureDirectory, "cache");
      const stagingRoot = path.join(fixtureDirectory, "staging");
      await mkdir(stagingRoot);
      const { entry } = await createArchive(fixtureDirectory);
      await writeLegacyTree(cacheRoot, entry, FIRST_SOURCE);
      if (tarballContent != null) {
        const tarballs = path.join(cacheRoot, "tarballs");
        await mkdir(tarballs, { recursive: true });
        await writeFile(
          path.join(tarballs, tarballName(entry)),
          tarballContent,
        );
      }

      await expect(
        prepareUpstreamSource(entry, true, { cacheRoot, stagingRoot }),
      ).rejects.toThrow(expectedError);

      expect(await readdir(stagingRoot)).toEqual([]);
    },
  );

  it("extracts verified bytes offline under the canonical private root despite a matching legacy marker", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const cacheRoot = path.join(fixtureDirectory, "cache");
    const realStagingRoot = path.join(fixtureDirectory, "real-staging");
    const linkedStagingRoot = path.join(fixtureDirectory, "linked-staging");
    await mkdir(realStagingRoot);
    await symlink(realStagingRoot, linkedStagingRoot);

    const { bytes, entry } = await createArchive(fixtureDirectory);
    const tarballs = path.join(cacheRoot, "tarballs");
    await mkdir(tarballs, { recursive: true });
    await writeFile(path.join(tarballs, tarballName(entry)), bytes);
    const legacyTreeRoot = await writeLegacyTree(
      cacheRoot,
      entry,
      "tampered source\n",
    );

    const prepared = await prepareUpstreamSource(entry, true, {
      cacheRoot,
      stagingRoot: linkedStagingRoot,
    });
    const privateDirectory = path.dirname(prepared.sourceRoot);
    try {
      expect(prepared.sourceRoot).not.toBe(legacyTreeRoot);
      expect(prepared.sourceRoot).toBe(await realpath(prepared.sourceRoot));
      expect(
        prepared.sourceRoot.startsWith(await realpath(realStagingRoot)),
      ).toBe(true);
      expect(await readSourceFiles(prepared.sourceRoot)).toEqual(
        FIRST_SOURCE_FILES,
      );
      expect(new Set(await readdir(cacheRoot))).toEqual(
        new Set(["sources", "tarballs"]),
      );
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
      await expect(
        prepareUpstreamSource(
          { ...first.entry, ref: second.entry.ref },
          false,
          { cacheRoot, stagingRoot },
        ),
      ).rejects.toThrow("SHA-256 mismatch for eslint");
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
      new Set([tarballName(first.entry), tarballName(second.entry)]),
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
    const invalidArchiveBytes = Buffer.from(
      "not a valid gzip tarball\n".repeat(INVALID_ARCHIVE_REPEAT_COUNT),
    );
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

  it("replaces a corrupt archive without changing an open reader", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const cacheRoot = path.join(fixtureDirectory, "cache");
    const stagingRoot = path.join(fixtureDirectory, "staging");
    const { bytes, entry } = await createArchive(fixtureDirectory);
    const tarballPath = path.join(cacheRoot, "tarballs", tarballName(entry));
    await mkdir(path.dirname(tarballPath), { recursive: true });
    await writeFile(tarballPath, CORRUPT_ARCHIVE_BYTES);
    server.use(
      http.get(`${TARBALL_URL}/${entry.ref}`, () =>
        HttpResponse.arrayBuffer(bytes.buffer),
      ),
    );

    const reader = await open(tarballPath);
    try {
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

      expect(await reader.readFile("utf-8")).toBe(CORRUPT_ARCHIVE_BYTES);
      expect(Uint8Array.from(await readFile(tarballPath))).toEqual(bytes);
    } finally {
      await reader.close();
    }

    expect(await readdir(path.dirname(tarballPath))).toEqual([
      tarballName(entry),
    ]);
    expect(await readdir(stagingRoot)).toEqual([]);
  });

  it("rejects an HTTP error even when its archive digest is valid", async () => {
    const fixtureDirectory = await createFixtureDirectory();
    const cacheRoot = path.join(fixtureDirectory, "cache");
    const stagingRoot = path.join(fixtureDirectory, "staging");
    await mkdir(cacheRoot);
    await mkdir(stagingRoot);
    const { bytes, entry } = await createArchive(fixtureDirectory);
    server.use(
      http.get(`${TARBALL_URL}/${entry.ref}`, () =>
        HttpResponse.arrayBuffer(bytes.buffer, {
          status: SERVICE_UNAVAILABLE_STATUS,
        }),
      ),
    );

    await expect(
      prepareUpstreamSource(entry, false, { cacheRoot, stagingRoot }),
    ).rejects.toThrow("HTTP 503");

    expect(await readdir(cacheRoot)).toEqual([]);
    expect(await readdir(stagingRoot)).toEqual([]);
  });
});
