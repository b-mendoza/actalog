import { rm } from "node:fs/promises";
import path from "node:path";

const PATHS = [
  ".agents/",
  ".claude/",
  ".output/",
  "coverage/",
  "node_modules/",
  "pnpm-lock.yaml",
];

await Promise.all(
  PATHS.map(async (target) =>
    rm(path.join(import.meta.dirname, "..", target), {
      force: true,
      recursive: true,
    }),
  ),
);
