import { defineConfig, devices } from "@playwright/test";

// Start both frontend containers with `pnpm run e2e:up` before the suite runs.
export default defineConfig({
  projects: [
    {
      name: "main",
      testIgnore: /analytics\.test\.ts/v,
      use: { baseURL: "http://127.0.0.1:3000" },
    },
    {
      name: "analytics",
      testMatch: /analytics\.test\.ts/v,
      use: {
        baseURL: "http://127.0.0.1:3001",
        // Exercise human traffic without disabling the production SDK's bot filter.
        ...devices["Desktop Chrome"],
      },
    },
  ],
  reporter: [["list"], ["html", { open: "never" }]],
  testDir: "./e2e",
  timeout: 60_000,
});
