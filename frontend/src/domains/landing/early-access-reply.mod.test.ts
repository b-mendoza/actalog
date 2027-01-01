import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import type { EarlyAccessResult } from "#/domains/landing/early-access.mod";
import { requestEarlyAccess } from "#/domains/landing/early-access.mod";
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
const REQUEST_ID_A = "40e67ac7ecdc8cd49988776655443322";
const REFERENCE_A = "40e67ac7ecdc8cd4";
const FOREIGN_REFERENCE = "aaaaaaaaaaaaaaaa";
const HTTP_CONTENT_TOO_LARGE = 413;
const HTTP_TOO_MANY_REQUESTS = 429;
const TWO_ATTEMPTS = 2;

const WAITLIST_INPUT: EarlyAccessInput = {
  companyWebsite: "",
  email: "reader@example.com",
  form: "waitlist",
  framework: "",
};

const server = setupServer();

function serverFunctionUrl(): string {
  return new URL(SERVER_FN_PATH, location.origin).href;
}

// Mirrors TanStack Start serverFnFetcher.getResponse without checking response.ok on JSON
// and returning the Response instance on non-JSON 2xx replies.
async function resolveServerFunctionFetcherResponse(
  response: Response,
): Promise<unknown> {
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    return response.json();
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
  submit.mockReset();
  vi.restoreAllMocks();
  server.resetHandlers();
});

afterAll(() => {
  server.close();
});

test.each([
  [
    "429 platform JSON error without X-Request-ID",
    () =>
      HttpResponse.json(
        { code: HTTP_TOO_MANY_REQUESTS, message: "Too Many Requests" },
        { status: HTTP_TOO_MANY_REQUESTS },
      ),
    { reason: "network", stored: false } satisfies EarlyAccessResult,
  ],
  [
    "429 platform JSON error with X-Request-ID",
    () =>
      HttpResponse.json(
        { code: HTTP_TOO_MANY_REQUESTS, message: "Too Many Requests" },
        {
          headers: { [REQUEST_ID_HEADER]: REQUEST_ID_A },
          status: HTTP_TOO_MANY_REQUESTS,
        },
      ),
    {
      reason: "network",
      reference: REFERENCE_A,
      stored: false,
    } satisfies EarlyAccessResult,
  ],
  [
    "413 non-OK JSON claiming stored true",
    () =>
      HttpResponse.json(
        { stored: true },
        {
          headers: { [REQUEST_ID_HEADER]: REQUEST_ID_A },
          status: HTTP_CONTENT_TOO_LARGE,
        },
      ),
    {
      reason: "network",
      reference: REFERENCE_A,
      stored: false,
    } satisfies EarlyAccessResult,
  ],
  [
    "200 text/html proxy page returned as Response",
    () =>
      new HttpResponse("<html><body>Maintenance</body></html>", {
        headers: {
          "content-type": "text/html",
          [REQUEST_ID_HEADER]: REQUEST_ID_A,
        },
      }),
    {
      reason: "network",
      reference: REFERENCE_A,
      stored: false,
    } satisfies EarlyAccessResult,
  ],
  [
    "200 JSON missing reason field",
    () =>
      HttpResponse.json(
        { stored: false },
        { headers: { [REQUEST_ID_HEADER]: REQUEST_ID_A } },
      ),
    {
      reason: "network",
      reference: REFERENCE_A,
      stored: false,
    } satisfies EarlyAccessResult,
  ],
  [
    "200 JSON with unknown reason",
    () =>
      HttpResponse.json(
        { reason: "rate_limited", stored: false },
        { headers: { [REQUEST_ID_HEADER]: REQUEST_ID_A } },
      ),
    {
      reason: "network",
      reference: REFERENCE_A,
      stored: false,
    } satisfies EarlyAccessResult,
  ],
] as const)(
  "untrusted server reply (%s) falls back to network result",
  async (_label, buildResponse, expected) => {
    wireRpcTransport();
    server.use(http.post(serverFunctionUrl(), buildResponse));

    await expect(requestEarlyAccess(WAITLIST_INPUT)).resolves.toStrictEqual(
      expected,
    );
  },
);

test("foreign reference in JSON body is discarded and never overrides header reference", async () => {
  wireRpcTransport();
  let callCount = 0;
  server.use(
    http.post(serverFunctionUrl(), () => {
      callCount += 1;
      if (callCount === 1) {
        return HttpResponse.json({
          reason: "server",
          reference: FOREIGN_REFERENCE,
          stored: false,
        });
      }
      if (callCount === TWO_ATTEMPTS) {
        return HttpResponse.json(
          { reason: "server", reference: FOREIGN_REFERENCE, stored: false },
          { headers: { [REQUEST_ID_HEADER]: REQUEST_ID_A } },
        );
      }
      return HttpResponse.json({
        reference: FOREIGN_REFERENCE,
        stored: true,
      });
    }),
  );

  await expect(requestEarlyAccess(WAITLIST_INPUT)).resolves.toStrictEqual({
    reason: "server",
    stored: false,
  });
  await expect(requestEarlyAccess(WAITLIST_INPUT)).resolves.toStrictEqual({
    reason: "server",
    reference: REFERENCE_A,
    stored: false,
  });
  await expect(requestEarlyAccess(WAITLIST_INPUT)).resolves.toStrictEqual({
    stored: true,
  });
});
