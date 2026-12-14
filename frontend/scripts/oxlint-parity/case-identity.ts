import { createHash } from "node:crypto";
import path from "node:path";

import type { CapturedCase } from "./types.ts";
import { isRecord } from "./types.ts";

const CASE_HASH_HEX_LENGTH = 16;
const STRING_COLLATOR = new Intl.Collator("en");

const compareObjectKeys = (left: string, right: string): number => {
  const collated = STRING_COLLATOR.compare(left, right);
  if (collated !== 0) {
    return collated;
  }
  if (left < right) {
    return -1;
  }
  return left > right ? 1 : 0;
};

const sortKeysDeep = (
  value: unknown,
  compareKeys: (left: string, right: string) => number,
): unknown => {
  if (Array.isArray(value)) {
    return value.map((item) => sortKeysDeep(item, compareKeys));
  }
  if (isRecord(value)) {
    const sorted: Record<string, unknown> = {};
    const entries = Object.entries(value).toSorted(([left], [right]) =>
      compareKeys(left, right),
    );
    for (const [key, item] of entries) {
      if (item !== undefined) {
        sorted[key] = sortKeysDeep(item, compareKeys);
      }
    }
    return sorted;
  }
  return value;
};

const getRelativeInsideRoot = (root: string, target: string): string | null => {
  const relativePath = path.relative(path.resolve(root), path.resolve(target));
  return relativePath === "" ||
    relativePath === ".." ||
    relativePath.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relativePath)
    ? null
    : relativePath.split(path.sep).join("/");
};

const normalizeFilenameForHash = (
  filename: string | undefined,
  roots: ReadonlyArray<string | undefined>,
): string | undefined => {
  if (filename == null || !path.isAbsolute(filename)) {
    return filename;
  }
  for (const root of roots) {
    if (root == null) {
      continue;
    }
    const relative = getRelativeInsideRoot(root, filename);
    if (relative != null) {
      return relative;
    }
  }
  return filename;
};

export const hashCase = (payload: object): string =>
  createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex")
    .slice(0, CASE_HASH_HEX_LENGTH);

export const hashCapturedCase = (
  item: Omit<CapturedCase, "caseHash">,
  roots: ReadonlyArray<string | undefined>,
): string => {
  const hashFilename = normalizeFilenameForHash(item.filename, roots);
  return hashCase({
    ...(hashFilename != null && { filename: hashFilename }),
    ...(item.jsx != null && { jsx: item.jsx }),
    ...(item.sourceType != null && { sourceType: item.sourceType }),
    code: item.code,
    ...(item.globalReturn === true && { globalReturn: true }),
    ...(item.globals != null && {
      globals: sortKeysDeep(item.globals, compareObjectKeys),
    }),
    kind: item.kind,
    options: item.options,
    rule: item.rule,
    ...(item.settings != null && {
      settings: sortKeysDeep(item.settings, compareObjectKeys),
    }),
  });
};

export const canonicalizeOptions = (options: readonly unknown[]): string =>
  JSON.stringify(
    sortKeysDeep(options, (left, right) =>
      STRING_COLLATOR.compare(left, right),
    ),
  );
