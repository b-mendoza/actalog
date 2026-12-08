import process from "node:process";

import { formatParityOutput } from "./oxlint-parity/comparator.ts";
import { runParityHarness } from "./oxlint-parity/engine.ts";

const output = await runParityHarness({
  onProgress: (message) => {
    process.stderr.write(`${message}\n`);
  },
});

process.stdout.write(`${formatParityOutput(output.evaluation)}\n`);
process.exitCode = output.evaluation.shouldFail ? 1 : 0;
