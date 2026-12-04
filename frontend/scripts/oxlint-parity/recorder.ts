import { spawn } from "node:child_process";
import { once } from "node:events";
import process from "node:process";

import { CAPTURE_WORKER_FILENAME } from "./capture-worker.ts";
import type { CaptureBatchResult } from "./types.ts";
import { captureBatchResultSchema } from "./types.ts";

const WORKER_TIMEOUT_MS = 120_000;

export interface CaptureFileTarget {
  readonly filePath: string;
  readonly ruleName: string;
}

export interface CaptureRequest {
  readonly adapter: string;
  readonly files: readonly CaptureFileTarget[];
  readonly fixturesRootDir?: string;
  readonly sourceRoot: string;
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
): Promise<CaptureBatchResult> => {
  if (request.files.length === 0) {
    return { cases: [], failures: [] };
  }

  const child = spawn(
    process.execPath,
    ["--no-warnings", CAPTURE_WORKER_FILENAME],
    {
      cwd: request.sourceRoot,
      signal: AbortSignal.timeout(WORKER_TIMEOUT_MS),
      stdio: ["pipe", "pipe", "pipe"],
    },
  );

  const stdoutChunks: Buffer[] = [];
  const stderrChunks: Buffer[] = [];
  child.stdout.on("data", (chunk: Buffer) => {
    stdoutChunks.push(chunk);
  });
  child.stderr.on("data", (chunk: Buffer) => {
    stderrChunks.push(chunk);
  });

  child.stdin.end(JSON.stringify(request));
  const closeEvents: unknown[] = await once(child, "close");
  const [exitCode] = closeEvents;
  const stdout = Buffer.concat(stdoutChunks).toString("utf-8").trim();
  const stderr = Buffer.concat(stderrChunks).toString("utf-8").trim();
  return parseWorkerOutput(exitCode, stdout, stderr);
};
