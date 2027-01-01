import { createHash } from "node:crypto";
import { globSync, readFileSync } from "node:fs";

import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import zodCompiler from "zod-compiler/vite";

const SOURCE_FINGERPRINT_GLOB = "src/**/*.{ts,tsx,css}";
const SOURCE_FINGERPRINT_MANIFESTS = [
  "package.json",
  "pnpm-lock.yaml",
  "vite.config.ts",
] as const;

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
    devtools(),
    zodCompiler(),
    tailwindcss(),
    tanstackStart(),
    nitro({ sourcemap: true }),
    react({
      compiler: true,
    }),
  ],
});
