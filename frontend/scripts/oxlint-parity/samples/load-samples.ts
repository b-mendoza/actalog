import { readFileSync } from "node:fs";
import path from "node:path";

import { knownMissSamplesSchema } from "../types.ts";

const SAMPLES_PATH = path.join(import.meta.dirname, "known-misses.json");

export const loadKnownMissSamples = () => {
  const raw = readFileSync(SAMPLES_PATH, "utf-8");
  return knownMissSamplesSchema.parse(JSON.parse(raw));
};
