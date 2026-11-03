import { defineConfig } from "@playwright/test";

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
});
