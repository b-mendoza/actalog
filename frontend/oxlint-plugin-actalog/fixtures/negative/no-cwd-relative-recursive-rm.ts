import { rm as remove } from "node:fs/promises";
import * as fs from "node:fs";
remove(".claude", { recursive: true });
const target = `node_modules`;
fs.rmSync(target, { recursive: true });
const targets = [".agents", "coverage"];
targets.map((entry) => remove(entry, { recursive: true }));
[".output"].forEach((entry) => fs.rmSync(entry, { recursive: true }));

remove(`./${target}`, { recursive: true });
