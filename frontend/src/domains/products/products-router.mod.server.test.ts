import { TRPCError } from "@trpc/server";
import type { BeforeRequestHook } from "ky";
import ky, { SchemaValidationError } from "ky";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import type { MessageResponse } from "#/domains/products/products-router.mod.server";
import {
  BACKEND_HEALTH_CHECK_FAILURE_MESSAGE,
  productsRouter,
} from "#/domains/products/products-router.mod.server";
import { environmentSchema } from "#/shared/config/env/environment.mod.server";
import {
  createCallerFactory,
  createTRPCRequestContext,
} from "#/shared/libs/trpc/utils/initializer/initializer.mod.server";
import { getAppBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

vi.mock(import("#/shared/middlewares/app-bindings/app-bindings.mod"), () => ({
  getAppBindings: vi.fn(),
}));

const createProductsCaller = createCallerFactory(productsRouter);
const server = setupServer();

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});

afterEach(() => {
  server.resetHandlers();
});

afterAll(() => {
  server.close();
});

test("getMessage maps a rejected backend health request to BAD_GATEWAY", async () => {
  const backendHealthFailure = new Error("backend health request failed");
  const request = new Request("https://frontend.test/");
  // Inject this exact error so the test can check that the boundary preserves its cause.
  const beforeRequest: BeforeRequestHook = (): never => {
    throw backendHealthFailure;
  };

  vi.mocked(getAppBindings).mockReturnValue({
    environment: environmentSchema.parse({
      NODE_ENV: "test",
      BACKEND_URL: "https://backend.test/",
      POSTHOG_PROJECT_TOKEN: "phc_test_public_token",
      CONTACT_URL: "mailto:owner@actalog.test",
      EARLY_ACCESS_ENDPOINT: "https://lists.test/early-access",
      SITE_URL: "https://actalog.com",
      PRIVACY_CONTACT_EMAIL: "owner@actalog.test",
    }),
    httpClient: ky.create({
      baseUrl: new URL("https://backend.test/"),
      hooks: {
        beforeRequest: [beforeRequest],
      },
    }),
  });

  let failure: unknown = null;
  try {
    await createProductsCaller(createTRPCRequestContext(request), {
      signal: request.signal,
    }).getMessage();
  } catch (error) {
    failure = error;
  }

  expect.assert(failure instanceof TRPCError);
  expect(failure.code).toBe("BAD_GATEWAY");
  expect(failure.message).toBe(BACKEND_HEALTH_CHECK_FAILURE_MESSAGE);
  expect(failure.cause).toBe(backendHealthFailure);
});

const missingStatusResponse: Partial<MessageResponse> = {};

test.each([
  [
    "getMessage rejects a backend payload outside the health response schema",
    missingStatusResponse,
  ],
  ["getMessage rejects a non-reachable status", { status: "unreachable" }],
] as const)("%s", async (_title, invalidResponse) => {
  server.use(
    http.get("https://backend.test/api/health", () =>
      HttpResponse.json(invalidResponse),
    ),
  );
  const request = new Request("https://frontend.test/");
  vi.mocked(getAppBindings).mockReturnValue({
    environment: environmentSchema.parse({
      NODE_ENV: "test",
      BACKEND_URL: "https://backend.test/",
      POSTHOG_PROJECT_TOKEN: "phc_test_public_token",
      CONTACT_URL: "mailto:owner@actalog.test",
      EARLY_ACCESS_ENDPOINT: "https://lists.test/early-access",
      SITE_URL: "https://actalog.com",
      PRIVACY_CONTACT_EMAIL: "owner@actalog.test",
    }),
    httpClient: ky.create({ baseUrl: new URL("https://backend.test/") }),
  });

  let failure: unknown = null;
  try {
    await createProductsCaller(createTRPCRequestContext(request), {
      signal: request.signal,
    }).getMessage();
  } catch (error) {
    failure = error;
  }

  expect.assert(failure instanceof TRPCError);
  expect(failure.code).toBe("BAD_GATEWAY");
  expect(failure.message).toBe(BACKEND_HEALTH_CHECK_FAILURE_MESSAGE);
  expect.assert(failure.cause instanceof SchemaValidationError);
});

test("getMessage forwards caller cancellation to the backend request", async () => {
  const requestStarted = Promise.withResolvers<null>();
  const responseReady = Promise.withResolvers<null>();
  const response: MessageResponse = { status: "reachable" };
  server.use(
    http.get("https://backend.test/api/health", async () => {
      requestStarted.resolve(null);
      await responseReady.promise;
      return HttpResponse.json(response);
    }),
  );
  const controller = new AbortController();
  const request = new Request("https://frontend.test/", {
    signal: controller.signal,
  });
  vi.mocked(getAppBindings).mockReturnValue({
    environment: environmentSchema.parse({
      NODE_ENV: "test",
      BACKEND_URL: "https://backend.test/",
      POSTHOG_PROJECT_TOKEN: "phc_test_public_token",
      CONTACT_URL: "mailto:owner@actalog.test",
      EARLY_ACCESS_ENDPOINT: "https://lists.test/early-access",
      SITE_URL: "https://actalog.com",
      PRIVACY_CONTACT_EMAIL: "owner@actalog.test",
    }),
    httpClient: ky.create({ baseUrl: new URL("https://backend.test/") }),
  });
  const cancellation = new DOMException(
    "The caller stopped the request",
    "AbortError",
  );
  const result = createProductsCaller(createTRPCRequestContext(request), {
    signal: request.signal,
  }).getMessage();

  await requestStarted.promise;
  controller.abort(cancellation);
  responseReady.resolve(null);
  await expect(result).rejects.toMatchObject({
    code: "BAD_GATEWAY",
    message: BACKEND_HEALTH_CHECK_FAILURE_MESSAGE,
    cause: cancellation,
  });
});
