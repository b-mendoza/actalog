import { defineConfig } from "@playwright/test";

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
});
