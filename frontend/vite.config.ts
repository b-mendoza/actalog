import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/solid-start/plugin/vite";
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
    solid({ ssr: true }),
  ],
});
