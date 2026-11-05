import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

import { checkLandingBundle } from "./scripts/check-landing-bundle.ts";

export default defineConfig({
  css: {
    transformer: "lightningcss",
  },
  plugins: [
    devtools(),
    tailwindcss(),
    tanstackStart(),
    nitro({
      modules: [
        (nitroInstance) => {
          // Keep the preset's compiled hook, which writes deployment files.
          nitroInstance.hooks.hook("compiled", checkLandingBundle);
        },
      ],
    }),
    react({
      compiler: true,
    }),
  ],
});
