import { defineConfig } from "@playwright/test";

const ciFlag = process.env["CI"];
const isCi = ciFlag != null && ciFlag !== "";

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
  testIgnore: /(?:analytics|indexable|unavailable)\.test\.ts/v,
  timeout: 60_000,
  use: {
    baseURL: "http://127.0.0.1:3000",
  },
  // eslint-disable-next-line core-policy/playwright-web-server -- Playwright owns this landing preview and stops it when the suite ends.
  webServer: {
    command: isCi
      ? "pnpm exec vite preview --host 127.0.0.1 --port 3000 --strictPort"
      : "pnpm run build && pnpm exec vite preview --host 127.0.0.1 --port 3000 --strictPort",
    env: {
      BACKEND_URL: "http://127.0.0.1:8080",
      EARLY_ACCESS_ENDPOINT: "https://example.com/early-access",
    },
    reuseExistingServer: !isCi,
    timeout: 120_000,
    url: "http://127.0.0.1:3000",
  },
});
