import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { getGlobalStartContext } from "@tanstack/react-start";
import * as Schema from "effect/Schema";
import { http as mswHttp, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import {
  getLandingPageData,
  getSiteOrigin,
} from "#/domains/landing/landing-page-data.mod.server";
import { Route as RobotsRoute } from "#/routes/robots[.]txt";
import { Route as SitemapRoute } from "#/routes/sitemap[.]xml";
import {
  BASE_ORIGIN,
  createServerEntryHarness,
  DocumentShell,
  stubEnvironment,
} from "#/server-test-helpers.mod.server";
import {
  getPostHogBrowserConfig,
  POSTHOG_UI_HOST,
} from "#/shared/config/posthog/posthog-browser-config.mod.server";
import {
  INTERNAL_SERVER_ERROR_STATUS_CODE,
  NO_CONTENT_STATUS_CODE,
  OK_STATUS_CODE,
} from "#/shared/constants/http/status-codes/status-codes.mod";
import type { RequestRuntime } from "#/shared/libs/effect/request-runtime.mod.server";
import {
  attachWaitUntil,
  captureStdout,
  createWaitUntilRecorder,
  DEVELOPMENT_RAW_ENV,
  flushMicrotasks,
  OK_RESPONSE_INIT,
  parseDiagnosticLines,
  PRODUCTION_RAW_ENV,
  REQUEST_ID_HEADER,
  REQUEST_ID_HEX_PATTERN,
  SAFE_ERROR_MESSAGE,
  TEST_RAW_ENV,
} from "#/shared/libs/effect/request-runtime-test-helpers.mod.server";

const FIRST_RECORD_INDEX = 0;
const RELAY_INGEST_REWRITE_SOURCE = "/relay/:path(.*)";
const RELAY_ASSET_REWRITE_SOURCES = [
  "/relay/static/:path(.*)",
  "/relay/array/:path(.*)",
] as const;
const POSTHOG_INGEST_SUFFIX = ".i.posthog.com";
const POSTHOG_APP_SUFFIX = ".posthog.com";
const POSTHOG_ASSETS_SUFFIX = "-assets.i.posthog.com";
const POSTHOG_LOGS_HOST_PATTERN =
  /^https:\/\/[^\/]+\.posthog\.com\/i\/v1\/logs$/v;
const ROBOTS_ROUTE_PATH: typeof RobotsRoute.fullPath = "/robots.txt";
const SITEMAP_ROUTE_PATH: typeof SitemapRoute.fullPath = "/sitemap.xml";

const vercelRewriteDestinationSchema = Schema.Union([
  Schema.String,
  Schema.Struct({ service: Schema.String }),
]);
const vercelConfigSchema = Schema.Struct({
  rewrites: Schema.Array(
    Schema.Struct({
      destination: vercelRewriteDestinationSchema,
      source: Schema.String,
    }),
  ),
});

const server = setupServer();
const harness = createServerEntryHarness();

beforeAll(async () => {
  server.listen({ onUnhandledFrame: "error" });
  await harness.install();
});

afterEach(() => {
  harness.clearRouter();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  server.resetHandlers();
});

afterAll(() => {
  harness.uninstall();
  server.close();
});

function createHandlerRouter(
  routePath: string,
  onGet: (runtime: RequestRuntime) => Promise<Response> | Response,
) {
  const rootRoute = createRootRoute({ component: DocumentShell });
  const targetRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: routePath,
    server: {
      handlers: {
        async GET() {
          const startContext = getGlobalStartContext();
          expect.assert(startContext != null);
          return onGet(startContext.runtime);
        },
      },
    },
  });
  return createRouter({ routeTree: rootRoute.addChildren([targetRoute]) });
}

test("app bindings pass only the runtime key in context, log each projection operation, and keep secrets out of landing data", async () => {
  stubEnvironment(TEST_RAW_ENV);
  const stdoutLines = captureStdout();
  const contextKeySnapshots: string[][] = [];
  const landingResults: Array<Awaited<ReturnType<typeof getLandingPageData>>> =
    [];
  const originResults: string[] = [];
  const analyticsResults: Array<
    Awaited<ReturnType<typeof getPostHogBrowserConfig>>
  > = [];

  const response = await harness.fetchWithRouter(
    new Request(`${BASE_ORIGIN}/projection`),
    () => {
      const rootRoute = createRootRoute({ component: DocumentShell });
      const targetRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: "/projection",
        server: {
          handlers: {
            async GET() {
              const startContext = getGlobalStartContext();
              expect.assert(startContext != null);
              contextKeySnapshots.push(Object.keys(startContext));
              landingResults.push(
                await getLandingPageData(startContext.runtime),
              );
              originResults.push(await getSiteOrigin(startContext.runtime));
              analyticsResults.push(
                await getPostHogBrowserConfig(startContext.runtime),
              );
              return new Response("ok", OK_RESPONSE_INIT);
            },
          },
        },
      });
      return createRouter({ routeTree: rootRoute.addChildren([targetRoute]) });
    },
  );

  await flushMicrotasks();
  expect(response.status).toBe(OK_STATUS_CODE);
  const requestId = response.headers.get(REQUEST_ID_HEADER);
  expect.assert(requestId != null);
  expect(requestId).toMatch(REQUEST_ID_HEX_PATTERN);
  expect(contextKeySnapshots).toStrictEqual([["runtime"]]);

  const [landingData] = landingResults;
  expect(landingData).toStrictEqual({
    contactUrl: TEST_RAW_ENV["CONTACT_URL"],
    privacyContactEmail: TEST_RAW_ENV["PRIVACY_CONTACT_EMAIL"],
    siteUrl: TEST_RAW_ENV["SITE_URL"],
  });
  const serializedLanding = JSON.stringify(landingData);
  expect(serializedLanding).not.toContain(String(TEST_RAW_ENV["BACKEND_URL"]));
  expect(serializedLanding).not.toContain(
    String(TEST_RAW_ENV["EARLY_ACCESS_ENDPOINT"]),
  );
  expect(serializedLanding).not.toContain(
    String(TEST_RAW_ENV["POSTHOG_PROJECT_TOKEN"]),
  );
  expect(originResults).toStrictEqual([TEST_RAW_ENV["SITE_URL"]]);

  const anyString: unknown = expect.any(String);
  expect(analyticsResults).toStrictEqual([
    {
      apiKey: TEST_RAW_ENV["POSTHOG_PROJECT_TOKEN"],
      options: {
        api_host: "/relay",
        capture_exceptions: true,
        capture_performance: { web_vitals: true },
        defaults: anyString,
        disable_session_recording: true,
        person_profiles: "identified_only",
        ui_host: POSTHOG_UI_HOST,
      },
    },
  ]);

  const records = parseDiagnosticLines(stdoutLines);
  const completedOperations = records.filter(
    (record) => record["event"] === "operation.completed",
  );
  expect(completedOperations).toMatchObject([
    {
      operation: "landing.data",
      outcome: "ok",
      request_id: requestId,
      source: "getLandingPageData",
    },
    {
      operation: "site.origin",
      outcome: "ok",
      request_id: requestId,
      source: "getSiteOrigin",
    },
    {
      operation: "analytics.config",
      outcome: "ok",
      request_id: requestId,
      source: "getPostHogBrowserConfig",
    },
  ]);

  const completedRequests = records.filter(
    (record) => record["event"] === "request.completed",
  );
  expect(completedRequests).toHaveLength(1);
  expect(completedRequests[FIRST_RECORD_INDEX]).toMatchObject({
    outcome: "ok",
    request_id: requestId,
    status: OK_STATUS_CODE,
  });
});

test("app bindings return null browser analytics config in development", async () => {
  stubEnvironment(DEVELOPMENT_RAW_ENV);
  const stdoutLines = captureStdout();
  const analyticsResults: Array<
    Awaited<ReturnType<typeof getPostHogBrowserConfig>>
  > = [];

  const response = await harness.fetchWithRouter(
    new Request(`${BASE_ORIGIN}/dev-analytics`),
    () =>
      createHandlerRouter("/dev-analytics", async (runtime) => {
        analyticsResults.push(await getPostHogBrowserConfig(runtime));
        return new Response("ok", OK_RESPONSE_INIT);
      }),
  );

  await flushMicrotasks();
  expect(response.status).toBe(OK_STATUS_CODE);
  expect(analyticsResults).toStrictEqual([null]);
  const completedRequests = parseDiagnosticLines(stdoutLines).filter(
    (record) => record["event"] === "request.completed",
  );
  expect(completedRequests).toHaveLength(1);
});

test("app bindings return safe 500 and ENV_INVALID without running downstream code when POSTHOG_PROJECT_TOKEN is empty", async () => {
  stubEnvironment({ ...TEST_RAW_ENV, POSTHOG_PROJECT_TOKEN: "" });
  const stdoutLines = captureStdout();
  const routeExecuted = vi.fn();

  const response = await harness.fetchWithRouter(
    new Request(`${BASE_ORIGIN}/blocked-by-env`),
    () =>
      createHandlerRouter("/blocked-by-env", () => {
        routeExecuted();
        return new Response("ok", OK_RESPONSE_INIT);
      }),
  );

  expect(routeExecuted).not.toHaveBeenCalled();
  expect(response.status).toBe(INTERNAL_SERVER_ERROR_STATUS_CODE);
  expect(await response.text()).toBe(SAFE_ERROR_MESSAGE);
  const requestId = response.headers.get(REQUEST_ID_HEADER);
  expect.assert(requestId != null);
  expect(requestId).toMatch(REQUEST_ID_HEX_PATTERN);

  const records = parseDiagnosticLines(stdoutLines);
  expect(records).toHaveLength(1);
  expect(records[FIRST_RECORD_INDEX]).toMatchObject({
    code: "ENV_INVALID",
    field: "POSTHOG_PROJECT_TOKEN",
    request_id: requestId,
    status: INTERNAL_SERVER_ERROR_STATUS_CODE,
  });
});

test("robots.txt and sitemap.xml routes return public origin metadata with expected content types through Start", async () => {
  stubEnvironment(TEST_RAW_ENV);
  const stdoutLines = captureStdout();

  const robotsHandlers = RobotsRoute.options.server?.handlers;
  const sitemapHandlers = SitemapRoute.options.server?.handlers;
  expect.assert(
    typeof robotsHandlers === "object" &&
      typeof robotsHandlers.GET === "function",
  );
  expect.assert(
    typeof sitemapHandlers === "object" &&
      typeof sitemapHandlers.GET === "function",
  );

  const createMetadataRouter = () => {
    const rootRoute = createRootRoute({ component: DocumentShell });
    const robotsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: ROBOTS_ROUTE_PATH,
      server: {
        handlers: {
          async GET({ params, pathname, request }) {
            const startContext = getGlobalStartContext();
            expect.assert(
              startContext != null && typeof robotsHandlers.GET === "function",
            );
            const result = await robotsHandlers.GET({
              context: startContext,
              next: vi.fn(),
              params,
              pathname,
              request,
            });
            expect.assert(result instanceof Response);
            return result;
          },
        },
      },
    });
    const sitemapRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: SITEMAP_ROUTE_PATH,
      server: {
        handlers: {
          async GET({ params, pathname, request }) {
            const startContext = getGlobalStartContext();
            expect.assert(
              startContext != null && typeof sitemapHandlers.GET === "function",
            );
            const result = await sitemapHandlers.GET({
              context: startContext,
              next: vi.fn(),
              params,
              pathname,
              request,
            });
            expect.assert(result instanceof Response);
            return result;
          },
        },
      },
    });
    return createRouter({
      routeTree: rootRoute.addChildren([robotsRoute, sitemapRoute]),
    });
  };

  const robotsResponse = await harness.fetchWithRouter(
    new Request(`${BASE_ORIGIN}${ROBOTS_ROUTE_PATH}`),
    createMetadataRouter,
  );
  const sitemapResponse = await harness.fetchWithRouter(
    new Request(`${BASE_ORIGIN}${SITEMAP_ROUTE_PATH}`),
    createMetadataRouter,
  );

  await flushMicrotasks();
  expect(robotsResponse.headers.get("Content-Type")).toBe(
    "text/plain; charset=utf-8",
  );
  const robotsText = await robotsResponse.text();
  expect(robotsText).toContain("Sitemap: https://actalog.invalid/sitemap.xml");
  expect(robotsText).not.toContain(
    String(TEST_RAW_ENV["POSTHOG_PROJECT_TOKEN"]),
  );

  expect(sitemapResponse.headers.get("Content-Type")).toBe(
    "application/xml; charset=utf-8",
  );
  const sitemapText = await sitemapResponse.text();
  expect(sitemapText).toContain("<loc>https://actalog.invalid/</loc>");
  expect(sitemapText).not.toContain(
    String(TEST_RAW_ENV["EARLY_ACCESS_ENDPOINT"]),
  );

  const siteOriginOperations = parseDiagnosticLines(stdoutLines).filter(
    (record) =>
      record["event"] === "operation.completed" &&
      record["operation"] === "site.origin",
  );
  expect(siteOriginOperations).toMatchObject([
    { operation: "site.origin", outcome: "ok", source: "getSiteOrigin" },
    { operation: "site.origin", outcome: "ok", source: "getSiteOrigin" },
  ]);
});

test("PostHog browser UI host and telemetry export host match the region in vercel.json rewrites", async () => {
  stubEnvironment(PRODUCTION_RAW_ENV);
  captureStdout();
  const capturedExportUrls: string[] = [];
  server.use(
    mswHttp.post(POSTHOG_LOGS_HOST_PATTERN, ({ request }) => {
      capturedExportUrls.push(request.url);
      return new HttpResponse(null, { status: NO_CONTENT_STATUS_CODE });
    }),
  );

  const vercelJsonPath = path.join(process.cwd(), "..", "vercel.json");
  const rawVercelConfig = JSON.parse(await readFile(vercelJsonPath, "utf-8"));
  const vercelConfig =
    Schema.decodeUnknownSync(vercelConfigSchema)(rawVercelConfig);
  const ingestRewrite = vercelConfig.rewrites.find(
    (rewrite) => rewrite.source === RELAY_INGEST_REWRITE_SOURCE,
  );
  expect.assert(typeof ingestRewrite?.destination === "string");
  const relayIngestHost = new URL(ingestRewrite.destination).hostname;
  expect(relayIngestHost.endsWith(POSTHOG_INGEST_SUFFIX)).toBe(true);
  const expectedRegion = relayIngestHost.slice(
    0,
    -POSTHOG_INGEST_SUFFIX.length,
  );

  const recorder = createWaitUntilRecorder();
  const request = attachWaitUntil(
    new Request(`${BASE_ORIGIN}/region-check`),
    recorder.waitUntil,
  );
  const configs: Array<Awaited<ReturnType<typeof getPostHogBrowserConfig>>> =
    [];

  await harness.fetchWithRouter(request, () =>
    createHandlerRouter("/region-check", async (runtime) => {
      configs.push(await getPostHogBrowserConfig(runtime));
      return new Response("ok", OK_RESPONSE_INIT);
    }),
  );
  await recorder.settle();

  const [browserConfig] = configs;
  expect.assert(browserConfig != null);
  const browserUiHost = new URL(browserConfig.options.ui_host).hostname;
  expect(browserUiHost).toBe(`${expectedRegion}${POSTHOG_APP_SUFFIX}`);

  expect(capturedExportUrls).toHaveLength(1);
  const [exportedUrl] = capturedExportUrls;
  expect.assert(exportedUrl != null);
  expect(new URL(exportedUrl).hostname).toBe(relayIngestHost);

  for (const source of RELAY_ASSET_REWRITE_SOURCES) {
    const assetRewrite = vercelConfig.rewrites.find(
      (rewrite) => rewrite.source === source,
    );
    expect.assert(typeof assetRewrite?.destination === "string");
    expect(new URL(assetRewrite.destination).hostname).toBe(
      `${expectedRegion}${POSTHOG_ASSETS_SUFFIX}`,
    );
  }
});
