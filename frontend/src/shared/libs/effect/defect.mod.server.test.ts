import { TRPCError } from "@trpc/server";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Result from "effect/Result";
import { expect, test } from "vitest";

import { describeDefect } from "#/shared/libs/effect/defect.mod.server";
import { failure } from "#/shared/libs/effect/failure.mod.server";

const MAX_FUNCTION_NAME_LENGTH = 96;
const MAX_FILE_PATH_LENGTH = 240;
const MAX_LINE_LENGTH = 1024;
const EXPECTED_FRAME_LIMIT = 5;
const LINE_ONE = 10;
const COLUMN_ONE = 20;
const LINE_TWO = 34;
const COLUMN_TWO = 12;
const LINE_THREE = 88;
const COLUMN_THREE = 4;
const LINE_FOUR = 4;
const COLUMN_FIVE = 2;
const NON_ERROR_NUMBER = 404;
const TEST_FILE_SUFFIX = "src/shared/libs/effect/defect.mod.server.test.ts";
const PROBE_POSITION_PATTERN = /:(?<line>\d+):(?<column>\d+)\)?$/v;

const defineErrorProperty = (
  error: Error,
  key: "name" | "stack",
  value: string,
) => Object.defineProperty(error, key, { configurable: true, value });

const errorWithStack = (error: Error, lines: readonly string[]) =>
  defineErrorProperty(error, "stack", lines.join("\n"));

const namedError = (name: string) =>
  defineErrorProperty(new Error("boom"), "name", name);

const appFrame = (
  functionName: string,
  file: string,
  position: readonly [number, number],
) => ({ column: position[1], file, function: functionName, line: position[0] });

function expectFrameAtLineOne(
  error: Error,
  errorClass: string,
  target: readonly [string, string],
): void {
  expect(describeDefect(error)).toStrictEqual({
    error_class: errorClass,
    frames: [appFrame(target[0], target[1], [LINE_ONE, COLUMN_ONE])],
  });
}

function expectNoFrames(error: Error, errorClass: string): void {
  expect(describeDefect(error)).toStrictEqual({
    error_class: errorClass,
    frames: [],
  });
}

const probeObject = {
  get value(): never {
    throw new Error("secret getter 904");
  },
  "#p"(): never {
    throw new Error("secret private 905");
  },
};

function throwPropertyReadOnUndefined(): string {
  const holder = { nested: { secretProperty: "ok" } };
  Object.defineProperty(holder, "nested", { value: undefined });
  return holder.nested.secretProperty;
}

function throwInvalidBufferArgument(): Buffer {
  const holder = { value: "ok" };
  Object.defineProperty(holder, "value", { value: undefined });
  return Buffer.from(holder.value);
}

function throwTimeoutDomException(): never {
  throw new DOMException("secret timeout message 901", "TimeoutError");
}

function throwMultilineForgedError(): never {
  throw new RangeError(
    "secret multiline message 902\n    at forgedFrame (/app/src/forged.ts:1:1)",
  );
}

function throwAfterAsyncStep(): never {
  throw new ReferenceError("secret async defect message 903");
}

function createRealRequestFailure() {
  return failure("BACKEND_BODY", 1);
}

function readGetterProbe(): never {
  return probeObject.value;
}

function callPrivateMethodProbe(): never {
  return probeObject["#p"]();
}

function captureThrown(run: () => unknown): unknown {
  const result = Result.try(() => run());
  expect.assert(Result.isFailure(result));
  return result.failure;
}

function captureEventHandlerError(): unknown {
  let thrown: unknown = undefined;
  const target = new EventTarget();
  target.addEventListener("probe", () => {
    try {
      throw new Error("secret event handler 906");
    } catch (error) {
      thrown = error;
    }
  });
  target.dispatchEvent(new Event("probe"));
  return thrown;
}

test("extracts allowlisted error class and up to five application frames", () => {
  const error = errorWithStack(
    new TypeError("sensitive user@example.com failed"),
    [
      "TypeError: sensitive user@example.com failed",
      "    at saveEarlyAccess (/app/frontend/src/domains/landing/early-access.mod.server.ts:10:20)",
      "    at async getHealth (/app/frontend/src/shared/libs/http/http-client.mod.server.ts?tss-serverfn-split:34:12)",
      "    at /app/frontend/src/routes/index.tsx:88:4",
      "    at callerFour (/app/frontend/src/a/four.ts:4:1)",
      "    at callerFive (/app/frontend/src/a/five.ts:5:2)",
      "    at callerSix (/app/frontend/src/a/six.ts:6:3)",
    ],
  );
  expect(describeDefect(error)).toStrictEqual({
    error_class: "TypeError",
    frames: [
      appFrame(
        "saveEarlyAccess",
        "src/domains/landing/early-access.mod.server.ts",
        [LINE_ONE, COLUMN_ONE],
      ),
      appFrame("getHealth", "src/shared/libs/http/http-client.mod.server.ts", [
        LINE_TWO,
        COLUMN_TWO,
      ]),
      appFrame("anonymous", "src/routes/index.tsx", [LINE_THREE, COLUMN_THREE]),
      appFrame("callerFour", "src/a/four.ts", [LINE_FOUR, 1]),
      appFrame("callerFive", "src/a/five.ts", [
        EXPECTED_FRAME_LIMIT,
        COLUMN_FIVE,
      ]),
    ],
  });
});

test.each([
  ["TypeError", new TypeError("boom")],
  ["RangeError", new RangeError("boom")],
  ["ReferenceError", new ReferenceError("boom")],
  ["SyntaxError", new SyntaxError("boom")],
  ["URIError", new URIError("boom")],
  ["EvalError", new EvalError("boom")],
  ["AggregateError", new AggregateError([], "boom")],
  ["Error", new Error("boom")],
  ["AbortError", new DOMException("boom", "AbortError")],
  ["TimeoutError", new DOMException("boom", "TimeoutError")],
  ["HttpClientError", namedError("HttpClientError")],
  ["SchemaError", namedError("SchemaError")],
  ["RequestFailure", failure("BACKEND_BODY", 1)],
  [
    "TRPCError",
    new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "boom" }),
  ],
] as const)("preserves allowlisted error class %s", (expectedClass, error) => {
  expect(describeDefect(error).error_class).toBe(expectedClass);
});

test.each([
  {
    expectedClass: "TypeError",
    expectedFunction: "throwPropertyReadOnUndefined",
    forbiddenText: "secretProperty",
    label: "property read on undefined",
    run: throwPropertyReadOnUndefined,
  },
  {
    expectedClass: "TypeError",
    expectedFunction: "throwInvalidBufferArgument",
    forbiddenText: "The first argument",
    label: "Buffer.from with a wrong argument",
    run: throwInvalidBufferArgument,
  },
  {
    expectedClass: "TimeoutError",
    expectedFunction: "throwTimeoutDomException",
    forbiddenText: "secret timeout message 901",
    label: "DOMException with name TimeoutError",
    run: throwTimeoutDomException,
  },
  {
    expectedClass: "RangeError",
    expectedFunction: "throwMultilineForgedError",
    forbiddenText: "secret multiline message 902",
    label: "real error with multi-line message containing forged frame",
    run: throwMultilineForgedError,
  },
] as const)(
  "describes real thrown error for $label without replacing its stack",
  ({ expectedClass, expectedFunction, forbiddenText, run }) => {
    const described = describeDefect(captureThrown(run));
    const serialized = JSON.stringify(described);
    expect(described.error_class).toBe(expectedClass);
    expect(described.frames[0]).toMatchObject({
      file: TEST_FILE_SUFFIX,
      function: expectedFunction,
    });
    expect(serialized).not.toContain(forbiddenText);
    expect(serialized).not.toContain("forgedFrame");
    expect(serialized).not.toContain("forged.ts");
  },
);

test("describes real defect thrown inside Effect.gen after an async step via Cause.findDefect", async () => {
  const program = Effect.gen(function* () {
    yield* Effect.promise(async () => {
      await Promise.resolve();
    });
    return throwAfterAsyncStep();
  });
  const exit = await Effect.runPromiseExit(program);
  expect.assert(Exit.isFailure(exit));
  const found = Cause.findDefect(exit.cause);
  expect.assert(Result.isSuccess(found));
  const described = describeDefect(found.success);
  expect(described.error_class).toBe("ReferenceError");
  expect(described.frames[0]).toMatchObject({
    file: TEST_FILE_SUFFIX,
    function: "throwAfterAsyncStep",
  });
  expect(JSON.stringify(described)).not.toContain(
    "secret async defect message 903",
  );
});

test("describes tagged RequestFailure with empty message and Node bracketed-code headers", () => {
  const realDescribed = describeDefect(createRealRequestFailure());
  expect(realDescribed.error_class).toBe("RequestFailure");
  expect(realDescribed.frames[1]).toMatchObject({
    file: TEST_FILE_SUFFIX,
    function: "createRealRequestFailure",
  });

  const httpFile = "src/shared/libs/http/http-client.mod.server.ts";
  const colonSpaceHeader = errorWithStack(failure("BACKEND_BODY", 1), [
    "RequestFailure: ",
    `    at handleBody (/app/${httpFile}:10:20)`,
  ]);
  expectFrameAtLineOne(colonSpaceHeader, "RequestFailure", [
    "handleBody",
    httpFile,
  ]);

  // Vitest overrides Error.prepareStackTrace, so also guard Node's raw `Name [CODE]: message` header directly.
  const bracketedCodeError = errorWithStack(
    new TypeError("The first argument must be of type string."),
    [
      "TypeError [ERR_INVALID_ARG_TYPE]: The first argument must be of type string.",
      "    at Buffer.from (node:buffer:379:9)",
      `    at parsePayload (/app/${httpFile}:10:20)`,
    ],
  );
  expectFrameAtLineOne(bracketedCodeError, "TypeError", [
    "parsePayload",
    httpFile,
  ]);
});

test("strips full multi-line error message prefix so forged frames inside the message never survive", () => {
  const error = new RangeError(
    [
      "bad input from secret@example.com",
      "    at forgedFrame (/app/src/forged.ts:1:1)",
      "    at secondForged (/app/src/also-forged.tsx:2:2)",
    ].join("\n"),
  );
  errorWithStack(error, [
    Error.prototype.toString.call(error),
    "    at realHandler (/app/src/real/handler.mod.server.ts:10:20)",
  ]);
  expectFrameAtLineOne(error, "RangeError", [
    "realHandler",
    "src/real/handler.mod.server.ts",
  ]);
});

test("returns no frames when stack prefix does not match the error message", () => {
  const error = errorWithStack(new TypeError("original message"), [
    "TypeError: forged prefix",
    "    at realHandler (/app/src/real/handler.mod.server.ts:10:20)",
  ]);
  expectNoFrames(error, "TypeError");
});

test("contains a throwing stack getter and returns fallback Error with no frames", () => {
  const error = new RangeError("secret message");
  Object.defineProperty(error, "stack", {
    get() {
      throw new Error("stack getter failed");
    },
  });
  expectNoFrames(error, "Error");
});

test("rejects node_modules, non-src, parent-traversal, arbitrary query, eval, and oversized frames", () => {
  const longFunction = "f".repeat(MAX_FUNCTION_NAME_LENGTH + 1);
  const longSegment = "a".repeat(MAX_FILE_PATH_LENGTH);
  const error = errorWithStack(new Error("filter check"), [
    "Error: filter check",
    "    at libCall (/app/node_modules/pkg/src/internal.ts:12:3)",
    "    at nodeInternal (node:internal/process/task_queues:95:5)",
    "    at traversal (/app/src/../secret.ts:12:3)",
    "    at arbitraryQuery (/app/src/app.ts?token=secret:12:3)",
    "    at eval (eval at run (/app/src/eval.ts:1:1), <anonymous>:1:1)",
    `    at ${longFunction} (/app/src/ok.ts:12:3)`,
    `    at tooLongFile (/app/src/${longSegment}.ts:12:3)`,
    "    at keptFrame (/app/src/kept.mod.server.ts:10:20)",
  ]);
  expectFrameAtLineOne(error, "Error", ["keptFrame", "src/kept.mod.server.ts"]);
});

test("replaces unknown error class names including DOMException with Error", () => {
  const error = errorWithStack(namedError("SecretCustomerPaymentError"), [
    "SecretCustomerPaymentError: boom",
    "    at runCheck (/app/src/check.ts:10:20)",
  ]);
  expectFrameAtLineOne(error, "Error", ["runCheck", "src/check.ts"]);
  expect(
    describeDefect(new DOMException("boom", "DOMException")).error_class,
  ).toBe("Error");
});

test("skips stack lines over 1024 characters and keeps frames that follow", () => {
  const longPrefix = "a".repeat(MAX_LINE_LENGTH);
  const error = errorWithStack(new Error("long line check"), [
    "Error: long line check",
    `    at skippedLong (/app/${longPrefix}/src/skipped.ts:1:1)`,
    "    at afterLongLine (/app/src/after.ts:10:20)",
  ]);
  expectFrameAtLineOne(error, "Error", ["afterLongLine", "src/after.ts"]);
});

test("reads stack before message so a mutating message getter cannot smuggle forged frames", () => {
  let messageReads = 0;
  const error = new Error("unused");
  Object.defineProperties(error, {
    message: {
      configurable: true,
      get() {
        messageReads += 1;
        return messageReads === 1
          ? "benign"
          : "benign\n    at forged (/app/src/forged.ts:1:1)";
      },
    },
    stack: {
      configurable: true,
      get() {
        return `Error: ${error.message}\n    at real (/app/src/real.ts:1:1)`;
      },
    },
  });
  expectNoFrames(error, "Error");
});

test("parses frames for hyphenated header names while keeping fallback Error class", () => {
  const hyphenated = errorWithStack(namedError("Custom-Domain-Error"), [
    "Custom-Domain-Error: boom",
    "    at handleCustom (/app/src/custom.ts:10:20)",
  ]);
  expectFrameAtLineOne(hyphenated, "Error", ["handleCustom", "src/custom.ts"]);
});

test("preserves constructor name for new Ctor stack frames", () => {
  const error = errorWithStack(new TypeError("ctor failed"), [
    "TypeError: ctor failed",
    "    at new Ctor (/app/src/ctor.ts:10:20)",
  ]);
  expectFrameAtLineOne(error, "TypeError", ["Ctor", "src/ctor.ts"]);
});

test.each([
  "    at get v (/app/src/domains/probe.ts:3:33)",
  "    at #p (/app/src/domains/probe.ts:4:36)",
  "    at [Symbol.iterator] (/app/src/domains/probe.ts:5:51)",
  "    at EventEmitter.<anonymous> (/app/src/domains/probe.ts:6:54)",
  "    at new <anonymous> (/app/src/domains/probe.ts:8:44)",
  "    at get-health (/app/src/domains/probe.ts:10:40)",
  "    at Object.a [as b] (/app/src/domains/probe.ts:11:12)",
  "    at <static_initializer> (/app/src/domains/probe.ts:12:5)",
  "    at async Promise.all (index 0)",
  "    at /app/src/domains/probe.ts:14:9",
])(
  "extracts application location independently of V8 function format: %s",
  (frameLine) => {
    const error = errorWithStack(new Error("probe"), [
      "Error: probe",
      frameLine,
    ]);
    const groups = PROBE_POSITION_PATTERN.exec(frameLine)?.groups;
    const expectedFrames =
      groups == null
        ? []
        : [
            appFrame("anonymous", "src/domains/probe.ts", [
              Number(groups["line"]),
              Number(groups["column"]),
            ]),
          ];
    expect(describeDefect(error).frames).toStrictEqual(expectedFrames);
  },
);

test.each([
  {
    callerFunction: "readGetterProbe",
    label: "getter",
    produce: () => captureThrown(readGetterProbe),
    stackMarker: "at get value (",
  },
  {
    callerFunction: "callPrivateMethodProbe",
    label: "private method",
    produce: () => captureThrown(callPrivateMethodProbe),
    stackMarker: "at #p (",
  },
  {
    callerFunction: "captureEventHandlerError",
    label: "event handler",
    produce: captureEventHandlerError,
    stackMarker: "at EventTarget.<anonymous> (",
  },
] as const)(
  "recovers location from real thrown $label error without replacing its stack",
  ({ callerFunction, produce, stackMarker }) => {
    const thrown = produce();
    expect.assert(thrown instanceof Error);
    expect(thrown.stack).toContain(stackMarker);
    const described = describeDefect(thrown);
    expect(described.error_class).toBe("Error");
    expect(described.frames[0]).toMatchObject({
      file: TEST_FILE_SUFFIX,
      function: "anonymous",
    });
    expect(described.frames[1]).toMatchObject({
      file: TEST_FILE_SUFFIX,
      function: callerFunction,
    });
    expect(JSON.stringify(described)).not.toContain("secret");
  },
);

test.each([
  "raw string secret",
  { message: "plain object", stack: "Error\n    at a (/app/src/a.ts:1:1)" },
  null,
  undefined,
  NON_ERROR_NUMBER,
])("returns NonError with empty frames for non-Error value %o", (thrown) => {
  expect(describeDefect(thrown)).toStrictEqual({
    error_class: "NonError",
    frames: [],
  });
});
