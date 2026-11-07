import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import zodCompiler from "zod-compiler/vite";

export default defineConfig({
  css: {
    transformer: "lightningcss",
  },
  plugins: [
    devtools(),
    zodCompiler(),
    tailwindcss(),
    tanstackStart(),
    nitro(),
    react({
      compiler: true,
    }),
  ],
});
