import { TRPCClientError } from "@trpc/client";
import { TRPCError } from "@trpc/server";
import * as Effect from "effect/Effect";
import { afterEach, expect, test, vi } from "vitest";

import { INTERNAL_SERVER_ERROR_STATUS_CODE } from "#/shared/constants/http/status-codes/status-codes.mod";
import { openRequest } from "#/shared/libs/effect/request-runtime.mod.server";
import {
  captureStdout,
  flushMicrotasks,
  INTERNAL_ERROR_RESPONSE_INIT,
  parseDiagnosticLines,
  PRODUCTION_LOGS_OFF_RAW_ENV,
  REQUEST_URL,
  runInStartEntry,
  TEST_RAW_ENV,
} from "#/shared/libs/effect/request-runtime-test-helpers.mod.server";

const RAW_DEFECT_SENTINEL = "SENTINEL_CAUSE_CHAIN_DEFECT_904";
const DEPTH_WITHIN_LIMIT_HOPS = 4;
const DEPTH_BEYOND_LIMIT_HOPS = 5;
const EXPECTED_TWO_DEFECTS_BEYOND_DEPTH = 2;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function captureRejection(operation: Promise<unknown>): Promise<unknown> {
  try {
    await operation;
  } catch (error: unknown) {
    return error;
  }
  return undefined;
}

function createNestedErrorChain(leaf: Error, hops: number): Error {
  let current = leaf;
  for (let index = 0; index < hops; index += 1) {
    current = new Error(`wrapper-${index}`, { cause: current });
  }
  return current;
}

test("report deduplicates real TRPCClientError wrapping TRPCError wrapping the safe error", async () => {
  const stdoutLines = captureStdout();
  const original = new TypeError(RAW_DEFECT_SENTINEL);

  await runInStartEntry(new Request(REQUEST_URL), async (incomingRequest) => {
    const opened = openRequest(incomingRequest, PRODUCTION_LOGS_OFF_RAW_ENV);
    expect.assert(!(opened instanceof Response));
    const safeRejection = await captureRejection(
      opened.runtime.run("landing.data", Effect.die(original)),
    );
    const trpcError = new TRPCError({
      cause: safeRejection,
      code: "INTERNAL_SERVER_ERROR",
      message: "server failure",
    });
    const clientError = new TRPCClientError("client failure", {
      cause: trpcError,
    });
    opened.runtime.report("ssr.loader", clientError);
    opened.finish(INTERNAL_SERVER_ERROR_STATUS_CODE);
    return new Response(null, INTERNAL_ERROR_RESPONSE_INIT);
  });

  await flushMicrotasks();
  const defects = parseDiagnosticLines(stdoutLines).filter(
    (record) => record["code"] === "UNEXPECTED_DEFECT",
  );
  expect(defects).toHaveLength(1);
  expect(defects[0]).toMatchObject({ operation: "landing.data" });
});

test("report follows cause chains up to depth 5 and stops beyond depth 5", async () => {
  const stdoutLines = captureStdout();
  const root = new TypeError("depth-root");
  const withinDepth = createNestedErrorChain(root, DEPTH_WITHIN_LIMIT_HOPS);
  const beyondDepth = createNestedErrorChain(root, DEPTH_BEYOND_LIMIT_HOPS);

  await runInStartEntry(new Request(REQUEST_URL), (incomingRequest) => {
    const opened = openRequest(incomingRequest, TEST_RAW_ENV);
    expect.assert(!(opened instanceof Response));
    opened.runtime.report("ssr.loader", root);
    opened.runtime.report("trpc", withinDepth);
    opened.runtime.report("request", beyondDepth);
    opened.finish(INTERNAL_SERVER_ERROR_STATUS_CODE);
    return new Response(null, INTERNAL_ERROR_RESPONSE_INIT);
  });

  await flushMicrotasks();
  const defects = parseDiagnosticLines(stdoutLines).filter(
    (record) => record["code"] === "UNEXPECTED_DEFECT",
  );
  expect(defects).toHaveLength(EXPECTED_TWO_DEFECTS_BEYOND_DEPTH);
  expect(defects.map((record) => record["operation"])).toStrictEqual([
    "ssr.loader",
    "request",
  ]);
});

test("report never throws when a cause getter throws and logs the error once", async () => {
  const stdoutLines = captureStdout();
  const poisoned = new TypeError("poisoned cause getter");
  Object.defineProperty(poisoned, "cause", {
    configurable: true,
    get() {
      throw new Error("cause getter exploded");
    },
  });

  await runInStartEntry(new Request(REQUEST_URL), (incomingRequest) => {
    const opened = openRequest(incomingRequest, TEST_RAW_ENV);
    expect.assert(!(opened instanceof Response));
    opened.runtime.report("ssr.loader", poisoned);
    opened.runtime.report("request", poisoned);
    opened.finish(INTERNAL_SERVER_ERROR_STATUS_CODE);
    return new Response(null, INTERNAL_ERROR_RESPONSE_INIT);
  });

  await flushMicrotasks();
  const defects = parseDiagnosticLines(stdoutLines).filter(
    (record) => record["code"] === "UNEXPECTED_DEFECT",
  );
  expect(defects).toHaveLength(1);
  expect(defects[0]).toMatchObject({
    error_class: "TypeError",
    operation: "ssr.loader",
  });
});

test("report terminates on a cyclic cause chain and logs the error once", async () => {
  const stdoutLines = captureStdout();
  const first = new TypeError("cycle-a");
  const second = new Error("cycle-b", { cause: first });
  Object.defineProperty(first, "cause", {
    configurable: true,
    value: second,
  });

  await runInStartEntry(new Request(REQUEST_URL), (incomingRequest) => {
    const opened = openRequest(incomingRequest, TEST_RAW_ENV);
    expect.assert(!(opened instanceof Response));
    opened.runtime.report("ssr.loader", first);
    opened.runtime.report("trpc", second);
    opened.finish(INTERNAL_SERVER_ERROR_STATUS_CODE);
    return new Response(null, INTERNAL_ERROR_RESPONSE_INIT);
  });

  await flushMicrotasks();
  const defects = parseDiagnosticLines(stdoutLines).filter(
    (record) => record["code"] === "UNEXPECTED_DEFECT",
  );
  expect(defects).toHaveLength(1);
  expect(defects[0]).toMatchObject({ operation: "ssr.loader" });
});
