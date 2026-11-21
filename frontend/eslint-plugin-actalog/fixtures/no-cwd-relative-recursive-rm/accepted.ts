import { rm } from "node:fs/promises";
import path from "node:path";
const targets = [".claude", "node_modules"];
targets.map((target) =>
  rm(path.join(import.meta.dirname, "..", target), { recursive: true }),
);
rm("/tmp/absolute", { recursive: true });
rm("C:/temp/absolute", { recursive: true });
rm("relative", { force: true, recursive: false });
export function local(rm: Function) {
  rm("relative", { recursive: true });
}
