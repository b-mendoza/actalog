import { fileURLToPath } from "node:url";

import solid from "@solidjs/vite-plugin";
import type { Plugin } from "vite";
import { configDefaults, defineConfig } from "vitest/config";

import toolingTestFiles from "./eslint-config/tooling-test-files.json" with { type: "json" };

const startEntry = fileURLToPath(
  import.meta.resolve("@tanstack/solid-start/package.json"),
);

const START_REQUEST_MODULES = new Set([
  "@tanstack/solid-start/server",
  "@tanstack/solid-start/server-entry",
]);

// The Start server modules import virtual modules that only the Start compiler plugin provides.
// Resolve them to the request API that the installed Start version uses.
const startRequestApi: Plugin = {
  enforce: "pre",
  name: "test-start-request-api",
  async resolveId(id) {
    return START_REQUEST_MODULES.has(id)
      ? // eslint-disable-next-line unicorn/no-this-outside-of-class -- Vite supplies the plugin resolver context on `this`.
        this.resolve(
          "@tanstack/start-server-core/request-response",
          startEntry,
          { skipSelf: true },
        )
      : null;
  },
};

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
        plugins: [startRequestApi, solid({ ssr: true })],
        test: {
          environment: "node",
          include: ["./src/**/*.server.test.ts"],
          name: "server",
        },
      },
      {
        plugins: [startRequestApi, solid({ dev: true })],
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
