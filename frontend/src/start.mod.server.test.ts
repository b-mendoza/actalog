import { http as mswHttp, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import {
  FORBIDDEN_STATUS_CODE,
  NO_CONTENT_STATUS_CODE,
} from "#/shared/constants/http/status-codes/status-codes.mod";
import {
  captureStdout,
  FORBIDDEN_BODY,
  OK_RESPONSE_INIT,
  parseDiagnosticLines,
  REMOTE_COLLECTOR_URLS,
  REQUEST_ID_HEADER,
  REQUEST_ID_HEX_PATTERN,
  runInStartEntry,
} from "#/shared/libs/effect/request-runtime-test-helpers.mod.server";
import { appBindingsMiddleware } from "#/shared/middlewares/app-bindings/app-bindings.mod";
import { serverFunctionErrorsMiddleware } from "#/shared/middlewares/server-function-errors/server-function-errors.mod";
import { startInstance } from "#/start";

const ATTACKER_ORIGIN = "https://attacker.invalid";
const CSRF_REPAIR_MESSAGE =
  "Check the same-origin request headers and proxy origin configuration. Do not disable CSRF.";
const REFERENCE_HEX_LENGTH = 16;
const SYNTHETIC_SECRET_TOKEN = "phc_must_never_appear_in_csrf_output";
const FIRST_RECORD_INDEX = 0;

const APP_ENVIRONMENT_KEYS = [
  "BACKEND_URL",
  "CONTACT_URL",
  "EARLY_ACCESS_ENDPOINT",
  "LOCAL_TRACES",
  "NODE_ENV",
  "POSTHOG_PROJECT_TOKEN",
  "POSTHOG_SERVER_LOGS",
  "PRIVACY_CONTACT_EMAIL",
  "RELEASE_SHA",
  "SITE_URL",
  "VERCEL_ENV",
  "VERCEL_GIT_COMMIT_SHA",
] as const;

const server = setupServer();

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  server.resetHandlers();
});

afterAll(() => {
  server.close();
});

function clearAppEnvironment(): void {
  for (const key of APP_ENVIRONMENT_KEYS) {
    vi.stubEnv(key, undefined);
  }
}

function registerCollectorSpy() {
  const collectorSpy = vi.fn(
    () => new HttpResponse(null, { status: NO_CONTENT_STATUS_CODE }),
  );
  server.use(
    ...REMOTE_COLLECTOR_URLS.map((url) => mswHttp.post(url, collectorSpy)),
  );
  return collectorSpy;
}

async function runFirstRequestMiddleware(
  request: Request,
  handlerType: "router" | "serverFn",
  nextSpy: () => Promise<never>,
) {
  const options = await startInstance.getOptions();
  expect.assert(options.requestMiddleware != null);
  const [firstMiddleware] = options.requestMiddleware;
  const handler = firstMiddleware.options.server;
  expect.assert(handler != null);
  const { pathname } = new URL(request.url);

  return runInStartEntry(request, async (incomingRequest) => {
    const result = await handler({
      context: undefined,
      handlerType,
      next: nextSpy,
      pathname,
      request: incomingRequest,
    });
    return result instanceof Response ? result : result.response;
  });
}

async function expectCsrfRejection(
  request: Request,
  handlerType: "router" | "serverFn",
): Promise<void> {
  clearAppEnvironment();
  const stdoutLines = captureStdout();
  const collectorSpy = registerCollectorSpy();
  const nextSpy = vi
    .fn<() => Promise<never>>()
    .mockRejectedValue(new Error("The request must not reach the handler"));

  const { response } = await runFirstRequestMiddleware(
    request,
    handlerType,
    nextSpy,
  );

  expect(response.status).toBe(FORBIDDEN_STATUS_CODE);
  const bodyText = await response.text();
  expect(bodyText).toBe(FORBIDDEN_BODY);
  const requestId = response.headers.get(REQUEST_ID_HEADER);
  expect.assert(requestId != null);
  expect(requestId).toMatch(REQUEST_ID_HEX_PATTERN);
  expect(nextSpy).not.toHaveBeenCalled();
  expect(collectorSpy).not.toHaveBeenCalled();

  const rawStdout = stdoutLines.join("\n");
  expect(rawStdout).not.toContain(ATTACKER_ORIGIN);
  expect(rawStdout).not.toContain(SYNTHETIC_SECRET_TOKEN);
  expect(bodyText).not.toContain(ATTACKER_ORIGIN);
  expect(bodyText).not.toContain(SYNTHETIC_SECRET_TOKEN);

  const records = parseDiagnosticLines(stdoutLines);
  expect(records).toHaveLength(1);
  expect(records[FIRST_RECORD_INDEX]).toMatchObject({
    code: "CSRF_REJECTED",
    next: CSRF_REPAIR_MESSAGE,
    reference: requestId.slice(0, REFERENCE_HEX_LENGTH),
    request_id: requestId,
    status: FORBIDDEN_STATUS_CODE,
  });
}

test("Start orders CSRF middleware ahead of app bindings and installs global server function error middleware", async () => {
  const options = await startInstance.getOptions();
  expect.assert(options.requestMiddleware != null);
  const [firstMiddleware, secondMiddleware] = options.requestMiddleware;
  expect(firstMiddleware).not.toBe(appBindingsMiddleware);
  expect(secondMiddleware).toBe(appBindingsMiddleware);
  expect(options.functionMiddleware).toStrictEqual([
    serverFunctionErrorsMiddleware,
  ]);
});

test("Start rejects cross-origin GET server functions with 403, request ID, and CSRF_REJECTED log without app configuration", async () => {
  await expectCsrfRejection(
    new Request("https://actalog.com/_serverFn/submit", {
      headers: {
        authorization: `Bearer ${SYNTHETIC_SECRET_TOKEN}`,
        origin: ATTACKER_ORIGIN,
      },
    }),
    "serverFn",
  );
});

test.each(["POST", "PUT", "PATCH", "DELETE"] as const)(
  "Start rejects cross-origin unsafe API %s requests with 403, request ID, and CSRF_REJECTED log without app configuration",
  async (method) => {
    await expectCsrfRejection(
      new Request("https://actalog.com/api/trpc/update", {
        headers: {
          authorization: `Bearer ${SYNTHETIC_SECRET_TOKEN}`,
          origin: ATTACKER_ORIGIN,
        },
        method,
      }),
      "router",
    );
  },
);

test.each([
  [
    "GET server function",
    {
      handlerType: "serverFn" as const,
      url: "https://actalog.com/_serverFn/submit",
    },
  ],
  [
    "POST API",
    {
      handlerType: "router" as const,
      method: "POST",
      url: "https://actalog.com/api/trpc/update",
    },
  ],
] as const)(
  "Start rejects %s requests with no origin headers without app configuration",
  async (_label, target) => {
    const request =
      "method" in target
        ? new Request(target.url, { method: target.method })
        : new Request(target.url);
    await expectCsrfRejection(request, target.handlerType);
  },
);

test.each([
  [
    "GET server function",
    {
      handlerType: "serverFn" as const,
      url: "https://actalog.com/_serverFn/submit",
    },
  ],
  [
    "POST API",
    {
      handlerType: "router" as const,
      method: "POST",
      url: "https://actalog.com/api/trpc/update",
    },
  ],
] as const)(
  "Start rejects %s requests with Sec-Fetch-Site cross-site and no Origin header",
  async (_label, target) => {
    const request =
      "method" in target
        ? new Request(target.url, {
            headers: { "sec-fetch-site": "cross-site" },
            method: target.method,
          })
        : new Request(target.url, {
            headers: { "sec-fetch-site": "cross-site" },
          });
    await expectCsrfRejection(request, target.handlerType);
  },
);

test.each(["GET", "HEAD", "OPTIONS"] as const)(
  "Start skips CSRF for ordinary public router %s requests",
  async (method) => {
    const options = await startInstance.getOptions();
    expect.assert(options.requestMiddleware != null);
    const [csrfMiddleware] = options.requestMiddleware;
    const handler = csrfMiddleware.options.server;
    expect.assert(handler != null);
    const reachedDownstream = new Error("The request reached its handler");
    const nextSpy = vi
      .fn<() => Promise<never>>()
      .mockRejectedValue(reachedDownstream);
    const capturedReasons: unknown[] = [];

    await runInStartEntry(
      new Request("https://actalog.com/", {
        headers: { origin: ATTACKER_ORIGIN },
        method,
      }),
      async (incomingRequest) => {
        const [settled] = await Promise.allSettled([
          handler({
            context: undefined,
            handlerType: "router",
            next: nextSpy,
            pathname: "/",
            request: incomingRequest,
          }),
        ]);
        expect.assert(settled.status === "rejected");
        capturedReasons.push(settled.reason);
        return new Response(null, OK_RESPONSE_INIT);
      },
    );

    expect(nextSpy).toHaveBeenCalledTimes(1);
    expect(capturedReasons).toStrictEqual([reachedDownstream]);
  },
);
