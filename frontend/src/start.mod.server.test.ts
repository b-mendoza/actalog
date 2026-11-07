import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { startInstance } from "#/start";

const FORBIDDEN = 403;

beforeEach(() => {
  vi.stubEnv("BACKEND_URL", "https://backend.invalid/");
  vi.stubEnv("POSTHOG_PROJECT_TOKEN", "phc_test_public_token");
  vi.stubEnv("POSTHOG_DEBUG", "false");
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("CONTACT_URL", "mailto:owner@actalog.test");
  vi.stubEnv("EARLY_ACCESS_ENDPOINT", "https://lists.invalid/early-access");
  vi.stubEnv("SITE_URL", "https://actalog.com");
  vi.stubEnv("PRIVACY_CONTACT_EMAIL", "owner@actalog.test");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

test.each([
  {
    headers: { "sec-fetch-site": "cross-site" },
    handlerType: "serverFn",
    pathname: "/_server/submit",
  },
  {
    headers: { origin: "https://attacker.invalid" },
    handlerType: "serverFn",
    pathname: "/_server/submit",
  },
  {
    headers: { origin: "https://attacker.invalid" },
    handlerType: "router",
    pathname: "/api/trpc/update",
  },
] as const)(
  "Start rejects a cross-site $handlerType request with $headers",
  async ({ headers, handlerType, pathname }) => {
    const options = await startInstance.getOptions();
    expect.assert(options.requestMiddleware != null);
    const [middleware] = options.requestMiddleware;
    const handler = middleware.options.server;
    expect.assert(handler != null);
    const next = vi
      .fn<() => Promise<never>>()
      .mockRejectedValue(new Error("The request must not reach the handler"));
    const response = await handler({
      request: new Request(`https://actalog.com${pathname}`, {
        method: "POST",
        headers,
      }),
      pathname,
      // eslint-disable-next-line no-undefined -- TanStack requires undefined for middleware without context.
      context: undefined,
      handlerType,
      next,
    });
    expect.assert(response instanceof Response);
    expect(response.status).toBe(FORBIDDEN);
    expect(next).not.toHaveBeenCalled();
  },
);

test.each([
  {
    headers: { "sec-fetch-site": "same-origin" },
    method: "POST",
    handlerType: "serverFn",
    pathname: "/_server/submit",
  },
  {
    headers: { origin: "https://actalog.com" },
    method: "POST",
    handlerType: "router",
    pathname: "/api/trpc/update",
  },
  { headers: {}, method: "GET", handlerType: "router", pathname: "/" },
] as const)(
  "Start accepts a legitimate $method $handlerType request",
  async ({ headers, method, handlerType, pathname }) => {
    const options = await startInstance.getOptions();
    expect.assert(options.requestMiddleware != null);
    const [middleware] = options.requestMiddleware;
    const handler = middleware.options.server;
    expect.assert(handler != null);
    const completed = new Error("The request reached its handler");
    const next = vi.fn<() => Promise<never>>().mockRejectedValue(completed);
    await expect(
      handler({
        request: new Request(`https://actalog.com${pathname}`, {
          method,
          headers,
        }),
        pathname,
        // eslint-disable-next-line no-undefined -- TanStack requires undefined for middleware without context.
        context: undefined,
        handlerType,
        next,
      }),
    ).rejects.toBe(completed);
    expect(next).toHaveBeenCalledOnce();
  },
);
