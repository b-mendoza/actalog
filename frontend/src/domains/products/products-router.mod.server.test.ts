import { TRPCError } from "@trpc/server";
import type { BeforeRequestHook } from "ky";
import ky from "ky";
import { expect, test, vi } from "vitest";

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

test("getMessage maps a rejected backend health request to BAD_GATEWAY", async () => {
  const backendHealthFailure = new Error("backend health request failed");
  const request = new Request("https://frontend.test/");
  const beforeRequest = vi.fn<BeforeRequestHook>((): never => {
    throw backendHealthFailure;
  });

  vi.mocked(getAppBindings).mockReturnValue({
    environment: environmentSchema.parse({
      NODE_ENV: "test",
      BACKEND_URL: "https://backend.test/",
      POSTHOG_PROJECT_TOKEN: "phc_test_public_token",
      POSTHOG_DEBUG: "false",
      VERCEL_ENV: "development",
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
    telemetryHttpClient: ky.create({
      baseUrl: new URL("https://backend.test/"),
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
  const [[beforeRequestState] = []] = beforeRequest.mock.calls;
  expect(beforeRequestState?.request).toMatchObject({
    method: "GET",
    url: "https://backend.test/api/health",
  });
});
