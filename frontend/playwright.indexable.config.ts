import { defineConfig } from "@playwright/test";

const ciFlag = process.env["CI"];
const isCi = ciFlag != null && ciFlag !== "";
const INDEXABLE_PORT = 3002;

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
  testMatch: /indexable\.test\.ts/v,
  timeout: 60_000,
  use: {
    baseURL: `http://127.0.0.1:${String(INDEXABLE_PORT)}`,
  },
  webServer: {
    command: isCi
      ? `pnpm exec vite preview --host 127.0.0.1 --port ${String(INDEXABLE_PORT)} --strictPort`
      : `pnpm run build && pnpm exec vite preview --host 127.0.0.1 --port ${String(INDEXABLE_PORT)} --strictPort`,
    env: {
      BACKEND_URL: "http://127.0.0.1:8080",
      SITE_URL: "https://actalog.com",
    },
    reuseExistingServer: !isCi,
    timeout: 120_000,
    url: `http://127.0.0.1:${String(INDEXABLE_PORT)}`,
  },
});
