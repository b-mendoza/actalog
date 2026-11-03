import { AsyncLocalStorage } from "node:async_hooks";

import { createMiddleware, createServerOnlyFn } from "@tanstack/react-start";
import type { KyInstance } from "ky";

import type { LandingSiteEnvironment } from "#/domains/landing/landing-site-environment.mod";
import { environmentSchema } from "#/shared/config/env/environment.mod.server";
import { createHttpClient } from "#/shared/libs/ky/http-client.mod.server";
import { createTelemetryHttpClient } from "#/shared/libs/ky/telemetry-http-client.mod.server";
import { invariant } from "#/shared/utils/invariant/invariant.mod";

interface AppBindingsValue {
  captureNonProduction: boolean;
  contactUrl: string;
  earlyAccessEndpoint: string;
  httpClient: KyInstance;
  posthogDebug: boolean;
  posthogHost: URL;
  posthogProjectToken: string;
  privacyContactEmail: string;
  siteEnvironment: LandingSiteEnvironment;
  siteUrl: string;
  telemetryHttpClient: KyInstance;
}

const AppBindingsStore = new AsyncLocalStorage<AppBindingsValue>();

export const appBindingsMiddleware = createMiddleware({
  type: "request",
}).server(async (options) => {
  const safeEnvironmentVariables = environmentSchema.parse(process.env);

  const httpClient = createHttpClient(safeEnvironmentVariables.BACKEND_URL);
  const telemetryHttpClient = createTelemetryHttpClient(
    safeEnvironmentVariables.BACKEND_URL,
    options.request.headers,
  );

  return AppBindingsStore.run(
    {
      captureNonProduction:
        safeEnvironmentVariables.POSTHOG_CAPTURE_NON_PRODUCTION,
      contactUrl: safeEnvironmentVariables.CONTACT_URL,
      earlyAccessEndpoint: safeEnvironmentVariables.EARLY_ACCESS_ENDPOINT,
      httpClient,
      posthogDebug: safeEnvironmentVariables.POSTHOG_DEBUG,
      posthogHost: safeEnvironmentVariables.POSTHOG_HOST,
      posthogProjectToken: safeEnvironmentVariables.POSTHOG_PROJECT_TOKEN,
      privacyContactEmail: safeEnvironmentVariables.PRIVACY_CONTACT_EMAIL,
      siteEnvironment: safeEnvironmentVariables.VERCEL_ENV,
      siteUrl: safeEnvironmentVariables.SITE_URL,
      telemetryHttpClient,
    },
    options.next,
  );
});

export const getAppBindings = createServerOnlyFn(() => {
  const store = AppBindingsStore.getStore();

  invariant(store != null, "Failed to retrieve app bindings store");

  return store;
});
