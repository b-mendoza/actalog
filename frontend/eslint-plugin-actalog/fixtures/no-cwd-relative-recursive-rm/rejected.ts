import { rm as remove } from "node:fs/promises";
import * as fs from "node:fs";
// eslint-disable-next-line actalog/no-cwd-relative-recursive-rm -- relative
remove(".claude", { recursive: true });
const target = `node_modules`;
// eslint-disable-next-line actalog/no-cwd-relative-recursive-rm -- relative
fs.rmSync(target, { recursive: true });
const targets = [".agents", "coverage"];
// eslint-disable-next-line actalog/no-cwd-relative-recursive-rm -- relative
targets.map((entry) => remove(entry, { recursive: true }));
// eslint-disable-next-line actalog/no-cwd-relative-recursive-rm -- relative
[".output"].forEach((entry) => fs.rmSync(entry, { recursive: true }));

// eslint-disable-next-line actalog/no-cwd-relative-recursive-rm -- relative
remove(`./${target}`, { recursive: true });
