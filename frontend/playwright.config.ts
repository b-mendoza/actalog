import { defineConfig } from "@playwright/test";

// Start these previews with `pnpm run preview:e2e` before the suite runs.
export default defineConfig({
  projects: [
    {
      name: "main",
      testIgnore: /(?:analytics|indexable|unavailable)\.test\.ts/v,
      use: { baseURL: "http://127.0.0.1:3000" },
    },
    {
      name: "unavailable",
      testMatch: /unavailable\.test\.ts/v,
      use: { baseURL: "http://127.0.0.1:3001" },
    },
    {
      name: "indexable",
      testMatch: /indexable\.test\.ts/v,
      use: { baseURL: "http://127.0.0.1:3002" },
    },
    {
      name: "analytics",
      testMatch: /analytics\.test\.ts/v,
      use: { baseURL: "http://127.0.0.1:3003" },
    },
  ],
  reporter: [["list"], ["html", { open: "never" }]],
  testDir: "./e2e",
  timeout: 60_000,
});
