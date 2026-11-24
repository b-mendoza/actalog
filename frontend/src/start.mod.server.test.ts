import { expect, test, vi } from "vitest";

import { appBindingsMiddleware } from "#/shared/middlewares/app-bindings/app-bindings.mod";
import { startInstance } from "#/start";

const MIDDLEWARE_COUNT = 2;
const FORBIDDEN = 403;

test("Start checks server functions even for safe methods", async () => {
  const options = await startInstance.getOptions();
  expect.assert(options.requestMiddleware != null);
  const [middleware] = options.requestMiddleware;
  const handler = middleware.options.server;
  expect.assert(handler != null);
  const next = vi
    .fn<() => Promise<never>>()
    .mockRejectedValue(new Error("The request must not reach the handler"));
  const response = await handler({
    request: new Request("https://actalog.com/_server/submit", {
      headers: { origin: "https://attacker.invalid" },
    }),
    pathname: "/_server/submit",
    // eslint-disable-next-line no-undefined -- TanStack requires undefined for middleware without context.
    context: undefined,
    handlerType: "serverFn",
    next,
  });
  expect.assert(response instanceof Response);
  expect(response.status).toBe(FORBIDDEN);
});

test("Start rejects unsafe router requests before app bindings", async () => {
  const options = await startInstance.getOptions();
  expect.assert(options.requestMiddleware != null);
  const [middleware] = options.requestMiddleware;
  const handler = middleware.options.server;
  expect.assert(handler != null);
  const next = vi
    .fn<() => Promise<never>>()
    .mockRejectedValue(new Error("The request must not reach the handler"));
  const response = await handler({
    request: new Request("https://actalog.com/api/trpc/update", {
      method: "POST",
      headers: { origin: "https://attacker.invalid" },
    }),
    pathname: "/api/trpc/update",
    // eslint-disable-next-line no-undefined -- TanStack requires undefined for middleware without context.
    context: undefined,
    handlerType: "router",
    next,
  });
  expect.assert(response instanceof Response);
  expect(response.status).toBe(FORBIDDEN);
});

test.each(["GET", "HEAD", "OPTIONS"])(
  "Start skips CSRF for public router %s requests",
  async (method) => {
    const options = await startInstance.getOptions();
    expect.assert(options.requestMiddleware != null);
    const [middleware] = options.requestMiddleware;
    const handler = middleware.options.server;
    expect.assert(handler != null);
    const completed = new Error("The request reached its handler");
    const next = vi.fn<() => Promise<never>>().mockRejectedValue(completed);

    await expect(
      handler({
        request: new Request("https://actalog.com/", {
          method,
          headers: { origin: "https://attacker.invalid" },
        }),
        pathname: "/",
        // eslint-disable-next-line no-undefined -- TanStack requires undefined for middleware without context.
        context: undefined,
        handlerType: "router",
        next,
      }),
    ).rejects.toBe(completed);
  },
);

test("Start creates fresh options and retains the middleware order", async () => {
  const first = await startInstance.getOptions();
  const second = await startInstance.getOptions();
  expect(first).not.toBe(second);
  expect.assert(
    first.requestMiddleware != null && second.requestMiddleware != null,
  );
  expect(second.requestMiddleware).not.toBe(first.requestMiddleware);
  expect(first.requestMiddleware).toHaveLength(MIDDLEWARE_COUNT);
  const [csrf, bindings] = first.requestMiddleware;
  expect(csrf).not.toBe(appBindingsMiddleware);
  expect(bindings).toBe(appBindingsMiddleware);
  expect(second.requestMiddleware).toHaveLength(MIDDLEWARE_COUNT);
  expect(second.requestMiddleware[0]).toBe(csrf);
  expect(second.requestMiddleware[1]).toBe(bindings);
});
