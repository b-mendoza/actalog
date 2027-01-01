import { createHash } from "node:crypto";
import { globSync, readFileSync } from "node:fs";

import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import type { Plugin } from "vite";
import { defineConfig } from "vite";

const SOURCE_FINGERPRINT_GLOB = "src/**/*.{ts,tsx,css}";
const SOURCE_FINGERPRINT_MANIFESTS = [
  "package.json",
  "pnpm-lock.yaml",
  "vite.config.ts",
] as const;
const SERVER_EFFECT_MODULE_PATTERN =
  /\/node_modules\/effect\/dist\/(?:http\/|observability\/|ManagedRuntime\.js)/v;
const SERVER_APP_MODULE_PATTERN = /\/src\/.*\.mod\.server\.ts(?:$|\?)/v;
const SERVER_BOUNDARY_ERROR_MESSAGE =
  "Server transport, telemetry or runtime entered the client. Keep it in a .mod.server.ts handler and import only effect/Schema in browser code.";

function compareCodeUnits(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function sourceRelease(): string {
  const hash = createHash("sha256");
  for (const path of [
    ...globSync(SOURCE_FINGERPRINT_GLOB),
    ...SOURCE_FINGERPRINT_MANIFESTS,
  ].toSorted(compareCodeUnits)) {
    hash.update(path).update("\0").update(readFileSync(path)).update("\0");
  }
  return `source-${hash.digest("hex")}`;
}

function isForbiddenClientModule(key: string): boolean {
  const id = key.replaceAll("\\", "/");
  return (
    SERVER_EFFECT_MODULE_PATTERN.test(id) || SERVER_APP_MODULE_PATTERN.test(id)
  );
}

function createServerBoundaryPlugin(): Plugin {
  return {
    name: "server-boundary",
    apply: "build",
    generateBundle(_, bundle) {
      // eslint-disable-next-line unicorn/no-this-outside-of-class -- Vite plugin hooks expose environment only on PluginContext via this.
      if (this.environment.name !== "client") return;
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== "chunk") continue;
        if (
          Object.keys(chunk.modules).some((key) => isForbiddenClientModule(key))
        ) {
          // eslint-disable-next-line unicorn/no-this-outside-of-class -- Rollup plugin hooks report build errors only via this.error on PluginContext.
          this.error(SERVER_BOUNDARY_ERROR_MESSAGE);
        }
      }
    },
  };
}

export default defineConfig({
  css: {
    transformer: "lightningcss",
  },
  environments: {
    ssr: {
      build: {
        sourcemap: true,
      },
      define: {
        SERVER_BUILD_ID: JSON.stringify(sourceRelease()),
      },
    },
  },
  plugins: [
    createServerBoundaryPlugin(),
    devtools(),
    tailwindcss(),
    tanstackStart({
      server: {
        entry: "./server.mod.server.ts",
      },
    }),
    nitro({ sourcemap: true }),
    react({
      compiler: true,
    }),
  ],
});
