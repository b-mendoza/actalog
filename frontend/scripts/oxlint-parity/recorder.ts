import { spawn } from "node:child_process";
import { once } from "node:events";
import process from "node:process";
import { text } from "node:stream/consumers";
import { fileURLToPath } from "node:url";

import type { CaptureBatchResult, CaptureRequest } from "./types.ts";
import { captureBatchResultSchema } from "./types.ts";

const WORKER_TIMEOUT_MS = 120_000;
const CAPTURE_WORKER_FILENAME = fileURLToPath(
  new URL("capture-worker.ts", import.meta.url),
);

interface CaptureOptions {
  readonly timeoutMs?: number;
}

const parseWorkerOutput = (
  code: unknown,
  stdout: string,
  stderr: string,
): CaptureBatchResult => {
  if (code !== 0) {
    const detail = stderr.length > 0 ? stderr : stdout;
    throw new Error(
      `Capture worker exited with code ${String(code)}: ${detail}`,
    );
  }
  const parsedJson: unknown = JSON.parse(stdout);
  return captureBatchResultSchema.parse(parsedJson);
};

export const captureFromFiles = async (
  request: CaptureRequest,
  options: CaptureOptions = {},
): Promise<CaptureBatchResult> => {
  if (request.files.length === 0) {
    return { cases: [], failures: [] };
  }

  const child = spawn(
    process.execPath,
    ["--no-warnings", CAPTURE_WORKER_FILENAME],
    {
      cwd: request.sourceRoot,
      signal: AbortSignal.timeout(options.timeoutMs ?? WORKER_TIMEOUT_MS),
      stdio: ["pipe", "pipe", "pipe"],
    },
  );

  const stdoutPromise = text(child.stdout);
  const stderrPromise = text(child.stderr);
  child.stdin.on("error", () => {
    // Ignore write errors if the worker exits before reading stdin.
  });
  child.stdin.end(JSON.stringify(request));

  const waitClose = async (): Promise<unknown[]> => once(child, "close");
  const [stdout, stderr, closeEvents] = await Promise.all([
    stdoutPromise,
    stderrPromise,
    waitClose(),
  ]);
  const [exitCode] = closeEvents;
  return parseWorkerOutput(exitCode, stdout.trim(), stderr.trim());
};
