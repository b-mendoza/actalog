import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

import { ResultAsync } from "neverthrow";

const HOST = "127.0.0.1";
const READY_TIMEOUT_MS = 120_000;
const POLL_INTERVAL_MS = 500;
const REQUEST_TIMEOUT_MS = 2000;
const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
// Run the installed Vite CLI with this Node binary, so no command comes from PATH.
const VITE_CLI_PATH = fileURLToPath(
  new URL("../node_modules/vite/bin/vite.js", import.meta.url),
);

// Clear inherited settings so every preview has a fixed runtime environment.
const previewEnvironment = {
  ALLOW_NOINDEX_BUILD: "false",
  BACKEND_URL: "http://127.0.0.1:8080",
  CONTACT_URL: "",
  EARLY_ACCESS_ENDPOINT: "",
  POSTHOG_CAPTURE_NON_PRODUCTION: "false",
  POSTHOG_DEBUG: "false",
  POSTHOG_PROJECT_TOKEN: "",
  PRIVACY_CONTACT_EMAIL: "",
  SITE_URL: "",
  VERCEL_ENV: "development",
};

// Each port matches one project baseURL in playwright.config.ts.
const previews = [
  {
    name: "main",
    port: 3000,
    environment: {
      ...previewEnvironment,
      // The reserved .invalid host fails submits without storing real rows.
      EARLY_ACCESS_ENDPOINT: "https://early-access.invalid/",
      // Preview capture stays off even with a configured token.
      POSTHOG_PROJECT_TOKEN: "phc_test_dummy_token",
      VERCEL_ENV: "preview",
    },
  },
  { name: "unavailable", port: 3001, environment: previewEnvironment },
  {
    name: "indexable",
    port: 3002,
    environment: { ...previewEnvironment, SITE_URL: "https://actalog.com" },
  },
  {
    name: "analytics",
    port: 3003,
    environment: {
      ...previewEnvironment,
      EARLY_ACCESS_ENDPOINT: "https://early-access.invalid/",
      POSTHOG_CAPTURE_NON_PRODUCTION: "true",
      POSTHOG_DEBUG: "true",
      POSTHOG_PROJECT_TOKEN: "phc_test_dummy_token",
    },
  },
] as const;

const stopController = new AbortController();

const children = previews.map((preview) => {
  const child = spawn(
    process.execPath,
    [
      VITE_CLI_PATH,
      "preview",
      "--host",
      HOST,
      "--port",
      String(preview.port),
      "--strictPort",
    ],
    { env: { ...process.env, ...preview.environment }, stdio: "inherit" },
  );
  child.once("exit", (code) => {
    if (stopController.signal.aborted) {
      return;
    }
    process.stderr.write(
      `The ${preview.name} preview on port ${String(preview.port)} exited with code ${String(code)}. Run pnpm run build, free the port, and start the previews again.\n`,
    );
    stopPreviews(FAILURE_EXIT_CODE);
  });
  return child;
});

function stopPreviews(exitCode: number): void {
  stopController.abort();
  for (const child of children) {
    child.kill("SIGTERM");
  }
  process.exitCode = exitCode;
}

process.once("SIGINT", () => {
  stopPreviews(SUCCESS_EXIT_CODE);
});
process.once("SIGTERM", () => {
  stopPreviews(SUCCESS_EXIT_CODE);
});

const isPreviewReady = async (url: string): Promise<boolean> => {
  const responseResult = await ResultAsync.fromPromise(
    fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }),
    (cause: unknown) => cause,
  );
  return responseResult.isOk() && responseResult.value.ok;
};

const waitForPreview = async (url: string, deadline: number): Promise<void> => {
  while (!stopController.signal.aborted && Date.now() < deadline) {
    // eslint-disable-next-line no-await-in-loop -- Readiness polls run one at a time against one preview.
    if (await isPreviewReady(url)) {
      return;
    }
    // eslint-disable-next-line no-await-in-loop -- The pause spaces out readiness polls.
    await delay(POLL_INTERVAL_MS);
  }
  if (stopController.signal.aborted) {
    return;
  }
  stopPreviews(FAILURE_EXIT_CODE);
  throw new Error(
    `The preview at ${url} did not respond within ${String(READY_TIMEOUT_MS)} ms. Run pnpm run build before pnpm run preview:e2e, and check the preview output above.`,
  );
};

const deadline = Date.now() + READY_TIMEOUT_MS;
await Promise.all(
  previews.map(async (preview) =>
    waitForPreview(`http://${HOST}:${String(preview.port)}`, deadline),
  ),
);
if (!stopController.signal.aborted) {
  process.stdout.write(
    `The e2e previews are ready on ports ${previews.map((preview) => String(preview.port)).join(", ")}. Run pnpm run test:e2e in another terminal.\n`,
  );
}
