import { defineConfig } from "@playwright/test";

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
});
