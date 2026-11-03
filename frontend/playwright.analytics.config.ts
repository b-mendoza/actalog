import { defineConfig } from "@playwright/test";

const ciFlag = process.env["CI"];
const isCi = ciFlag != null && ciFlag !== "";
const ANALYTICS_PORT = 3003;

export default defineConfig({
  reporter: [
    ["list"],
    [
      "html",
      {
        open: "never",
      },
    ],
  ],
  testDir: "./e2e",
  testMatch: /analytics\.test\.ts/v,
  timeout: 60_000,
  use: {
    baseURL: `http://127.0.0.1:${String(ANALYTICS_PORT)}`,
  },
  webServer: {
    command: isCi
      ? `pnpm exec vite preview --host 127.0.0.1 --port ${String(ANALYTICS_PORT)} --strictPort`
      : `pnpm run build && pnpm exec vite preview --host 127.0.0.1 --port ${String(ANALYTICS_PORT)} --strictPort`,
    env: {
      BACKEND_URL: "http://127.0.0.1:8080",
      EARLY_ACCESS_ENDPOINT: "https://example.com/early-access",
      POSTHOG_CAPTURE_NON_PRODUCTION: "true",
      POSTHOG_DEBUG: "true",
      POSTHOG_PROJECT_TOKEN: "phc_test_dummy_token",
    },
    reuseExistingServer: !isCi,
    timeout: 120_000,
    url: `http://127.0.0.1:${String(ANALYTICS_PORT)}`,
  },
});
