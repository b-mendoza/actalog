import { isRecord } from "./types.ts";

const STRING_COLLATOR = new Intl.Collator("en");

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

export const canonicalizeOptions = (options: readonly unknown[]): string =>
  JSON.stringify(
    sortKeysDeep(options, (left, right) =>
      STRING_COLLATOR.compare(left, right),
    ),
  );
