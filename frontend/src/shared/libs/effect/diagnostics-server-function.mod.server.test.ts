import { expect, test, vi } from "vitest";

import { INTERNAL_SERVER_ERROR_STATUS_CODE } from "#/shared/constants/http/status-codes/status-codes.mod";
import {
  createDiagnostics,
  requestFields,
} from "#/shared/libs/effect/diagnostics.mod.server";

const ROOT_URL = "https://actalog.test/";
const SECRET_MESSAGE = "SENTINEL_SERVER_FUNCTION_DIAGNOSTIC_MESSAGE";
const FIRST_FRAME = "submitAction src/domains/landing/early-access.mod.ts:24:5";

test("diagnostics.report records server.function defects with serverFunctionErrorsMiddleware source and strips the error message", () => {
  const stdoutLines: string[] = [];
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    stdoutLines.push(
      typeof chunk === "string" ? chunk : new TextDecoder().decode(chunk),
    );
    return true;
  });

  const fields = requestFields(
    new Request(ROOT_URL),
    { NODE_ENV: "production" },
    "build-id",
  );
  const diagnostics = createDiagnostics(fields, "production");
  const defect = new TypeError(SECRET_MESSAGE);
  Object.defineProperty(defect, "stack", {
    configurable: true,
    value: [
      `TypeError: ${SECRET_MESSAGE}`,
      "    at submitAction (/app/src/domains/landing/early-access.mod.ts:24:5)",
    ].join("\n"),
  });

  diagnostics.report("server.function", defect);
  diagnostics.complete(INTERNAL_SERVER_ERROR_STATUS_CODE);

  const drained = diagnostics.drain();
  expect(stdoutLines.join("\n")).not.toContain(SECRET_MESSAGE);
  const completed = drained.find(
    ({ attributes }) =>
      attributes.event === "operation.completed" &&
      attributes.operation === "server.function",
  );
  expect.assert(completed != null);
  expect(completed.attributes).toMatchObject({
    code: "UNEXPECTED_DEFECT",
    error_class: "TypeError",
    frame_0: FIRST_FRAME,
    frame_count: 1,
    level: "ERROR",
    operation: "server.function",
    outcome: "defect",
    source: "serverFunctionErrorsMiddleware",
  });
});
