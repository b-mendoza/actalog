import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import posthog from "posthog-js";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import {
  requestEarlyAccess,
  saveErrorMessage,
} from "#/domains/landing/early-access.mod";
import type { EarlyAccessInput } from "#/domains/landing/early-access-form.mod";

const { submit } = vi.hoisted(() => ({
  submit:
    vi.fn<
      (options: {
        readonly data: EarlyAccessInput;
        readonly fetch?: typeof fetch;
        readonly headers?: HeadersInit;
      }) => Promise<unknown>
    >(),
}));

vi.mock(import("@tanstack/react-start"), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    createServerFn: (options) => {
      const builder = original.createServerFn(options);
      const validate = builder.validator;
      vi.spyOn(builder, "validator").mockImplementation((validator) => {
        const validated = validate(validator);
        const buildFetcher = validated.handler;
        vi.spyOn(validated, "handler").mockImplementation((handler) =>
          Object.assign(submit, buildFetcher(handler)),
        );
        return validated;
      });
      return builder;
    },
  };
});

const SERVER_FN_PATH = "/_serverFn/submitEarlyAccess";
const REQUEST_ID_HEADER = "X-Request-ID";
const SESSION_ID_HEADER = "X-POSTHOG-SESSION-ID";
const DISTINCT_ID_HEADER = "X-POSTHOG-DISTINCT-ID";
const REQUEST_ID_A = "40e67ac7ecdc8cd49988776655443322";
const REFERENCE_A = "40e67ac7ecdc8cd4";
const REQUEST_ID_B = "998877665544332240e67ac7ecdc8cd4";
const REFERENCE_B = "9988776655443322";
const SESSION_A = "01955c6e-1234-7abc-8def-0123456789ab";
const SESSION_B = "01955c6e-5678-7def-9abc-fedcba987654";
const INVALID_UUID_V4 = "550e8400-e29b-41d4-a716-446655440000";
const HTTP_FORBIDDEN = 403;
const HTTP_INTERNAL_SERVER_ERROR = 500;
const TWO_ATTEMPTS = 2;
const BASE_SAVE_ERROR =
  "We could not save that. Try again, or reach us on X or LinkedIn.";

const WAITLIST_INPUT: EarlyAccessInput = {
  companyWebsite: "",
  email: "reader@example.com",
  form: "waitlist",
  framework: "",
};

const originalLoadedDescriptor = Object.getOwnPropertyDescriptor(
  posthog,
  "__loaded",
);
const server = setupServer();

function serverFunctionUrl(): string {
  return new URL(SERVER_FN_PATH, location.origin).href;
}

function restorePostHogLoaded(): void {
  if (originalLoadedDescriptor == null) {
    Reflect.deleteProperty(posthog, "__loaded");
    return;
  }
  Object.defineProperty(posthog, "__loaded", originalLoadedDescriptor);
  posthog.__loaded = false;
}

// Mirrors TanStack Start serverFnFetcher.getResponse without checking response.ok on JSON
// and returning the Response instance on non-JSON 2xx replies.
async function resolveServerFunctionFetcherResponse(
  response: Response,
): Promise<unknown> {
  if (response.headers.get("x-tss-raw-response") === "thrown") {
    throw new Error(await response.text());
  }
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const payload = await response.json();
    if (typeof payload === "object" && payload != null && "defect" in payload) {
      throw new Error("The request could not be completed.");
    }
    return payload;
  }
  if (!response.ok) {
    throw new Error(await response.text());
  }
  return response;
}

function wireRpcTransport(): void {
  submit.mockImplementation(async ({ data, fetch: customFetch, headers }) => {
    expect.assert(customFetch != null);
    const response = await customFetch(serverFunctionUrl(), {
      body: JSON.stringify(data),
      ...(headers != null && { headers }),
      method: "POST",
    });
    return resolveServerFunctionFetcherResponse(response);
  });
}

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});

afterEach(() => {
  restorePostHogLoaded();
  Reflect.deleteProperty(posthog, "get_session_id");
  submit.mockReset();
  vi.restoreAllMocks();
  server.resetHandlers();
});

afterAll(() => {
  server.close();
});

test("successful submission returns stored true without a reference", async () => {
  wireRpcTransport();
  server.use(
    http.post(serverFunctionUrl(), () =>
      HttpResponse.json(
        { stored: true },
        { headers: { [REQUEST_ID_HEADER]: REQUEST_ID_A } },
      ),
    ),
  );

  await expect(requestEarlyAccess(WAITLIST_INPUT)).resolves.toStrictEqual({
    stored: true,
  });
  expect(submit).toHaveBeenCalledOnce();
  expect(submit.mock.calls[0]?.[0].data).toStrictEqual(WAITLIST_INPUT);
});

test.each<readonly ["invalid" | "server" | "network"]>([
  ["invalid"],
  ["server"],
  ["network"],
])(
  "typed 200 %s failure attaches the 16-character X-Request-ID prefix",
  async (reason) => {
    wireRpcTransport();
    server.use(
      http.post(serverFunctionUrl(), () =>
        HttpResponse.json(
          { reason, stored: false },
          { headers: { [REQUEST_ID_HEADER]: REQUEST_ID_A } },
        ),
      ),
    );

    await expect(requestEarlyAccess(WAITLIST_INPUT)).resolves.toStrictEqual({
      reason,
      reference: REFERENCE_A,
      stored: false,
    });
  },
);

test.each([
  [
    "500 text response",
    () =>
      new HttpResponse("The request could not be completed.", {
        headers: {
          "content-type": "text/plain",
          [REQUEST_ID_HEADER]: REQUEST_ID_A,
        },
        status: HTTP_INTERNAL_SERVER_ERROR,
      }),
  ],
  [
    "403 CSRF text response",
    () =>
      new HttpResponse("Forbidden", {
        headers: {
          "content-type": "text/plain",
          [REQUEST_ID_HEADER]: REQUEST_ID_A,
        },
        status: HTTP_FORBIDDEN,
      }),
  ],
  [
    "serialized defect after 200 response",
    () =>
      HttpResponse.json(
        { defect: true },
        { headers: { [REQUEST_ID_HEADER]: REQUEST_ID_A } },
      ),
  ],
] as const)(
  "thrown server function after %s returns network with the 16-character reference",
  async (_label, buildResponse) => {
    wireRpcTransport();
    server.use(http.post(serverFunctionUrl(), buildResponse));

    await expect(requestEarlyAccess(WAITLIST_INPUT)).resolves.toStrictEqual({
      reason: "network",
      reference: REFERENCE_A,
      stored: false,
    });
  },
);

test("offline rejection before any response returns network without a reference", async () => {
  wireRpcTransport();
  const onPost = vi.fn(() => HttpResponse.error());
  server.use(http.post(serverFunctionUrl(), onPost));

  await expect(requestEarlyAccess(WAITLIST_INPUT)).resolves.toStrictEqual({
    reason: "network",
    stored: false,
  });
  expect(onPost).toHaveBeenCalledOnce();
});

test.each([
  ["missing header", undefined],
  ["short hex", "40e67ac7ecdc8cd4"],
  ["too long hex", `${REQUEST_ID_A}0`],
  ["uppercase hex", REQUEST_ID_A.toUpperCase()],
  ["non-hex characters", "zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz"],
] as const)(
  "invalid X-Request-ID (%s) is ignored and omits reference",
  async (_label, headerValue) => {
    wireRpcTransport();
    server.use(
      http.post(serverFunctionUrl(), () =>
        HttpResponse.json(
          { reason: "server", stored: false },
          headerValue == null
            ? undefined
            : { headers: { [REQUEST_ID_HEADER]: headerValue } },
        ),
      ),
    );

    await expect(requestEarlyAccess(WAITLIST_INPUT)).resolves.toStrictEqual({
      reason: "server",
      stored: false,
    });
  },
);

test("overlapping requests resolving out of order each keep their own reference", async () => {
  const firstHeadersCaptured = Promise.withResolvers<null>();
  const finishFirstDeserialize = Promise.withResolvers<null>();
  let callCount = 0;
  submit.mockImplementation(async ({ data, fetch: customFetch, headers }) => {
    expect.assert(customFetch != null);
    callCount += 1;
    const isFirstCall = callCount === 1;
    const response = await customFetch(serverFunctionUrl(), {
      body: JSON.stringify(data),
      ...(headers != null && { headers }),
      method: "POST",
    });
    if (isFirstCall) {
      firstHeadersCaptured.resolve(null);
      await finishFirstDeserialize.promise;
    }
    return resolveServerFunctionFetcherResponse(response);
  });
  let responseCount = 0;
  server.use(
    http.post(serverFunctionUrl(), () => {
      responseCount += 1;
      return responseCount === 1
        ? HttpResponse.json(
            { reason: "server", stored: false },
            { headers: { [REQUEST_ID_HEADER]: REQUEST_ID_A } },
          )
        : HttpResponse.json(
            { reason: "network", stored: false },
            { headers: { [REQUEST_ID_HEADER]: REQUEST_ID_B } },
          );
    }),
  );

  const firstPromise = requestEarlyAccess(WAITLIST_INPUT);
  await firstHeadersCaptured.promise;
  const secondResult = await requestEarlyAccess(WAITLIST_INPUT);
  finishFirstDeserialize.resolve(null);
  const firstResult = await firstPromise;

  expect(secondResult).toStrictEqual({
    reason: "network",
    reference: REFERENCE_B,
    stored: false,
  });
  expect(firstResult).toStrictEqual({
    reason: "server",
    reference: REFERENCE_A,
    stored: false,
  });
});

test("sequential offline attempt after a referenced failure never reuses the previous reference", async () => {
  wireRpcTransport();
  let callCount = 0;
  server.use(
    http.post(serverFunctionUrl(), () => {
      callCount += 1;
      return callCount === 1
        ? HttpResponse.json(
            { reason: "server", stored: false },
            { headers: { [REQUEST_ID_HEADER]: REQUEST_ID_A } },
          )
        : HttpResponse.error();
    }),
  );

  await expect(requestEarlyAccess(WAITLIST_INPUT)).resolves.toStrictEqual({
    reason: "server",
    reference: REFERENCE_A,
    stored: false,
  });
  await expect(requestEarlyAccess(WAITLIST_INPUT)).resolves.toStrictEqual({
    reason: "network",
    stored: false,
  });
});

test("initialized PostHog sends rotated UUIDv7 session IDs on each attempt and never reads distinct ID", async () => {
  wireRpcTransport();
  const capturedHeaders: Array<readonly [string | null, string | null]> = [];
  server.use(
    http.post(serverFunctionUrl(), ({ request }) => {
      capturedHeaders.push([
        request.headers.get(SESSION_ID_HEADER),
        request.headers.get(DISTINCT_ID_HEADER),
      ]);
      return HttpResponse.json({ stored: true });
    }),
  );
  posthog.__loaded = true;
  const getSessionId = vi
    .spyOn(posthog, "get_session_id")
    .mockReturnValueOnce(SESSION_A)
    .mockReturnValueOnce(SESSION_B);
  const getDistinctId = vi
    .spyOn(posthog, "get_distinct_id")
    .mockReturnValue("distinct-must-not-be-read");

  await expect(requestEarlyAccess(WAITLIST_INPUT)).resolves.toStrictEqual({
    stored: true,
  });
  await expect(requestEarlyAccess(WAITLIST_INPUT)).resolves.toStrictEqual({
    stored: true,
  });

  expect(getSessionId).toHaveBeenCalledTimes(TWO_ATTEMPTS);
  expect(getDistinctId).not.toHaveBeenCalled();
  expect(capturedHeaders).toStrictEqual([
    [SESSION_A, null],
    [SESSION_B, null],
  ]);
});

test("uninitialized PostHog does not read session or distinct IDs and sends no analytics headers", async () => {
  wireRpcTransport();
  const capturedHeaders: Array<readonly [string | null, string | null]> = [];
  server.use(
    http.post(serverFunctionUrl(), ({ request }) => {
      capturedHeaders.push([
        request.headers.get(SESSION_ID_HEADER),
        request.headers.get(DISTINCT_ID_HEADER),
      ]);
      return HttpResponse.json({ stored: true });
    }),
  );
  posthog.__loaded = false;
  const getSessionId = vi
    .spyOn(posthog, "get_session_id")
    .mockReturnValue(SESSION_A);
  const getDistinctId = vi
    .spyOn(posthog, "get_distinct_id")
    .mockReturnValue("distinct-must-not-be-read");

  await expect(requestEarlyAccess(WAITLIST_INPUT)).resolves.toStrictEqual({
    stored: true,
  });

  expect(getSessionId).not.toHaveBeenCalled();
  expect(getDistinctId).not.toHaveBeenCalled();
  expect(capturedHeaders).toStrictEqual([[null, null]]);
});

test.each([
  ["non-UUIDv7 session ID", INVALID_UUID_V4],
  ["empty session ID", ""],
] as const)(
  "invalid PostHog session value (%s) is omitted from request headers",
  async (_label, sessionValue) => {
    wireRpcTransport();
    const capturedSessionHeaders: Array<string | null> = [];
    server.use(
      http.post(serverFunctionUrl(), ({ request }) => {
        capturedSessionHeaders.push(request.headers.get(SESSION_ID_HEADER));
        return HttpResponse.json({ stored: true });
      }),
    );
    posthog.__loaded = true;
    vi.spyOn(posthog, "get_session_id").mockReturnValue(sessionValue);

    await expect(requestEarlyAccess(WAITLIST_INPUT)).resolves.toStrictEqual({
      stored: true,
    });
    expect(capturedSessionHeaders).toStrictEqual([null]);
  },
);

test("throwing or absent PostHog state does not prevent signup", async () => {
  wireRpcTransport();
  const capturedSessionHeaders: Array<string | null> = [];
  server.use(
    http.post(serverFunctionUrl(), ({ request }) => {
      capturedSessionHeaders.push(request.headers.get(SESSION_ID_HEADER));
      return HttpResponse.json({ stored: true });
    }),
  );

  posthog.__loaded = true;
  vi.spyOn(posthog, "get_session_id").mockImplementation(() => {
    throw new Error("PostHog session read failed");
  });
  await expect(requestEarlyAccess(WAITLIST_INPUT)).resolves.toStrictEqual({
    stored: true,
  });

  Reflect.set(posthog, "get_session_id", undefined);
  await expect(requestEarlyAccess(WAITLIST_INPUT)).resolves.toStrictEqual({
    stored: true,
  });

  Object.defineProperty(posthog, "__loaded", {
    configurable: true,
    get() {
      throw new TypeError("PostHog client unavailable");
    },
  });
  await expect(requestEarlyAccess(WAITLIST_INPUT)).resolves.toStrictEqual({
    stored: true,
  });

  expect(capturedSessionHeaders).toStrictEqual([null, null, null]);
});

test("saveErrorMessage omits reference when undefined and appends reference when present", () => {
  expect(saveErrorMessage(undefined)).toBe(BASE_SAVE_ERROR);
  expect(saveErrorMessage(REFERENCE_A)).toBe(
    `${BASE_SAVE_ERROR} Reference: ${REFERENCE_A}.`,
  );
});
