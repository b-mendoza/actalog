import { defineConfig } from "@playwright/test";

const ciFlag = process.env["CI"];
const isCi = ciFlag != null && ciFlag !== "";
const UNAVAILABLE_PORT = 3001;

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
  testMatch: /unavailable\.test\.ts/v,
  timeout: 60_000,
  use: {
    baseURL: `http://127.0.0.1:${String(UNAVAILABLE_PORT)}`,
  },
  webServer: {
    command: isCi
      ? `pnpm exec vite preview --host 127.0.0.1 --port ${String(UNAVAILABLE_PORT)} --strictPort`
      : `pnpm run build && pnpm exec vite preview --host 127.0.0.1 --port ${String(UNAVAILABLE_PORT)} --strictPort`,
    env: {
      BACKEND_URL: "http://127.0.0.1:8080",
    },
    reuseExistingServer: !isCi,
    timeout: 120_000,
    url: `http://127.0.0.1:${String(UNAVAILABLE_PORT)}`,
  },
});
