import { expect, test, vi } from "vitest";

import { CLIENT_CLOSED_REQUEST_STATUS_CODE } from "#/server-test-helpers.mod.server";
import {
  createDiagnostics,
  requestFields,
} from "#/shared/libs/effect/diagnostics.mod.server";
import { failure } from "#/shared/libs/effect/failure.mod.server";

const ROOT_URL = "https://actalog.test/";
const FIRST_RECORD_INDEX = 0;
const SINGLE_COUNT = 1;

function captureStdout(): string[] {
  const lines: string[] = [];
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    lines.push(
      typeof chunk === "string" ? chunk : new TextDecoder().decode(chunk),
    );
    return true;
  });
  return lines;
}

function createProductionDiagnostics() {
  const fields = requestFields(
    new Request(ROOT_URL),
    { NODE_ENV: "production" },
    "build-id",
  );
  return createDiagnostics(fields, "production");
}

test("diagnostics.complete marks status 499 as cancelled with WARN level when no operation failed or died", () => {
  captureStdout();
  const diagnostics = createProductionDiagnostics();

  diagnostics.complete(CLIENT_CLOSED_REQUEST_STATUS_CODE);

  const completed = diagnostics
    .drain()
    .filter(({ attributes }) => attributes.event === "request.completed");
  expect(completed).toHaveLength(SINGLE_COUNT);
  const record = completed[FIRST_RECORD_INDEX];
  expect.assert(record != null);
  expect(record.attributes).toMatchObject({
    level: "WARN",
    outcome: "cancelled",
    status: CLIENT_CLOSED_REQUEST_STATUS_CODE,
  });
  expect("code" in record.attributes).toBe(false);
});

test.each(["failure", "defect"] as const)(
  "diagnostics.complete keeps existing %s outcome when completing with status 499",
  (existingOutcome) => {
    captureStdout();
    const diagnostics = createProductionDiagnostics();
    const operation = diagnostics.begin("products.getMessage");
    if (existingOutcome === "failure") {
      operation.end(
        "failure",
        failure("BACKEND_TRANSPORT", new Error("connection reset")),
      );
    } else {
      operation.end("defect", new TypeError("unexpected bug"));
    }

    diagnostics.complete(CLIENT_CLOSED_REQUEST_STATUS_CODE);

    const completed = diagnostics
      .drain()
      .filter(({ attributes }) => attributes.event === "request.completed");
    expect(completed).toHaveLength(SINGLE_COUNT);
    expect(completed[FIRST_RECORD_INDEX]?.attributes).toMatchObject({
      level: "WARN",
      outcome: existingOutcome,
      status: CLIENT_CLOSED_REQUEST_STATUS_CODE,
    });
  },
);
