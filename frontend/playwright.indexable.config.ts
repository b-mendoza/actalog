import { defineConfig } from "@playwright/test";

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
});
