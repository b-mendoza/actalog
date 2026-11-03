import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

import { LANDING_CACHE_CONTROL } from "./src/domains/landing/vercel-cache-headers.mod.ts";

export default defineConfig({
  css: {
    transformer: "lightningcss",
  },
  plugins: [
    devtools(),
    tailwindcss(),
    tanstackStart({
      pages: [
        {
          path: "/",
          prerender: {
            enabled: true,
            headers: {
              "Cache-Control": LANDING_CACHE_CONTROL,
            },
          },
        },
      ],
      prerender: {
        autoStaticPathsDiscovery: false,
        crawlLinks: false,
        enabled: true,
        failOnError: true,
      },
    }),
    nitro(),
    react({
      compiler: true,
    }),
  ],
});
