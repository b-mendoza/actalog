import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, test } from "vitest";
import * as z from "zod";

import {
  LANDING_ASSET_CACHE_SOURCE,
  LANDING_CACHE_CONTROL,
  LANDING_CACHE_SOURCE,
  LANDING_FONT_CACHE_SOURCE,
  LANDING_IMMUTABLE_CACHE_CONTROL,
} from "#/domains/landing/vercel-cache-headers.mod";

const headerEntrySchema = z.object({
  key: z.string().trim(),
  value: z.string().trim(),
});

const headerBlockSchema = z.object({
  headers: z.array(headerEntrySchema),
  source: z.string().trim(),
});

const vercelHeaderSchema = z.object({
  headers: z.array(headerBlockSchema),
});

test("vercel.json sets the landing cache header for /", () => {
  const vercelJsonPath = path.join(process.cwd(), "..", "vercel.json");
  const vercelJsonText = readFileSync(vercelJsonPath, "utf-8");
  const vercelJsonValue: unknown = JSON.parse(vercelJsonText);
  const parsed = vercelHeaderSchema.safeParse(vercelJsonValue);

  expect.assert(parsed.success);

  expect(parsed.data.headers).toContainEqual({
    headers: [
      {
        key: "Cache-Control",
        value: LANDING_CACHE_CONTROL,
      },
    ],
    source: LANDING_CACHE_SOURCE,
  });
  expect(parsed.data.headers).toContainEqual({
    headers: [
      {
        key: "Cache-Control",
        value: LANDING_IMMUTABLE_CACHE_CONTROL,
      },
    ],
    source: LANDING_ASSET_CACHE_SOURCE,
  });
  expect(parsed.data.headers).toContainEqual({
    headers: [
      {
        key: "Cache-Control",
        value: LANDING_IMMUTABLE_CACHE_CONTROL,
      },
    ],
    source: LANDING_FONT_CACHE_SOURCE,
  });
});
