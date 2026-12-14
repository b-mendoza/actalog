import process from "node:process";

import { runParityHarness } from "./oxlint-parity/engine.ts";

const report = await runParityHarness({
  onProgress: (message) => {
    process.stderr.write(`${message}\n`);
  },
});

process.stdout.write(`${report.text}\n`);
process.exitCode = report.shouldFail ? 1 : 0;
