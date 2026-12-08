import { configDefaults, defineConfig } from "vitest/config";

import toolingTestFiles from "./eslint-config/tooling-test-files.json" with { type: "json" };

export default defineConfig({
  test: {
    coverage: {
      include: ["src/**/*.{ts,tsx}"],
      provider: "istanbul",
    },
    projects: [
      {
        test: {
          environment: "node",
          include: toolingTestFiles.map((glob) => `./${glob}`),
          name: "tooling",
        },
      },
      {
        test: {
          environment: "node",
          include: ["./src/**/*.server.test.ts"],
          name: "server",
        },
      },
      {
        test: {
          environment: "happy-dom",
          exclude: [...configDefaults.exclude, "./src/**/*.server.test.ts"],
          include: ["./src/**/*.test.{ts,tsx}"],
          name: "client",
          setupFiles: ["./src/tests/setup-test-environment.ts"],
        },
      },
    ],
    restoreMocks: true,
    unstubGlobals: true,
  },
});
