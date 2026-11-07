import fs from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
const targets = [".claude", "node_modules"];
targets.map((target) =>
  rm(path.join(import.meta.dirname, "..", target), { recursive: true }),
);
rm("/tmp/absolute", { recursive: true });
rm("relative", { force: true });
fs.rmSync("default-export-is-not-a-namespace", { recursive: true });
export function local(rm: Function) {
  rm("relative", { recursive: true });
}
