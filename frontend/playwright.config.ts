import { defineConfig } from "@playwright/test";

// Start the Docker services with `pnpm run e2e:up` before the suite runs.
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
        baseURL: "http://analytics.e2e.test:3001",
        launchOptions: {
          args: ["--host-resolver-rules=MAP analytics.e2e.test 127.0.0.1"],
        },
      },
    },
  ],
  reporter: [["list"], ["html", { open: "never" }]],
  testDir: "./e2e",
  timeout: 60_000,
});
