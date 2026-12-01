import { assert, beforeEach, expect, vi } from "vitest";
expect.assert ??= assert;
beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
import { mock } from "bun:test";
import { createRequire } from "node:module";
const fromMsw = createRequire(import.meta.resolve("msw/node"));
const nodeInterceptor = fromMsw.resolve("@mswjs/interceptors/fetch");
const webInterceptor = fromMsw.resolve("@mswjs/interceptors/fetch/web");
mock.module(nodeInterceptor, async () => await import(webInterceptor));
