import * as Result from "effect/Result";

const FRAME_LIMIT = 5;
const MAX_FRAME_LINE_LENGTH = 1024;
const MAX_FUNCTION_NAME_LENGTH = 96;
const MAX_FILE_PATH_LENGTH = 240;
const EMPTY_MESSAGE_COLON_PREFIX = ": \n";
const FRAME_LINE_PREFIX = "    at ";

const ALLOWED_ERROR_CLASSES = new Set([
  "TypeError",
  "RangeError",
  "ReferenceError",
  "SyntaxError",
  "URIError",
  "EvalError",
  "AggregateError",
  "Error",
  "AbortError",
  "TimeoutError",
  "HttpClientError",
  "SchemaError",
  "RequestFailure",
  "TRPCError",
]);

const STACK_HEADER_NAME_PATTERN = /^[\w$.\-]{1,96}(?: \[[A-Z][A-Z0-9_]*\])?/v;

const APP_LOCATION_PATTERN =
  /\/(?<file>src\/(?:[\w.$\[\]\-]+\/)*[\w.$\[\]\-]+\.tsx?)(?:\?tss-serverfn-split)?:(?<line>\d{1,8}):(?<column>\d{1,8})\)?$/v;

const FUNCTION_NAME_PATTERN =
  /^ {4}at (?:async |new )?(?<functionName>[\w$.]+) \(/v;

interface AppFrame {
  function: string;
  file: string;
  line: number;
  column: number;
}

function createEmptyDefect(errorClass: string) {
  return { error_class: errorClass, frames: [] };
}

function stripStackHeader(stack: string, message: string): string | undefined {
  const match = STACK_HEADER_NAME_PATTERN.exec(stack);
  if (match == null) {
    return undefined;
  }
  const remainder = stack.slice(match[0].length);
  if (message === "") {
    if (remainder.startsWith("\n")) {
      return remainder.slice(1);
    }
    if (remainder.startsWith(EMPTY_MESSAGE_COLON_PREFIX)) {
      return remainder.slice(EMPTY_MESSAGE_COLON_PREFIX.length);
    }
    return undefined;
  }
  const messageSuffix = `: ${message}\n`;
  return remainder.startsWith(messageSuffix)
    ? remainder.slice(messageSuffix.length)
    : undefined;
}

function isCandidateFrameLine(line: string): boolean {
  return (
    line.length <= MAX_FRAME_LINE_LENGTH &&
    line.startsWith(FRAME_LINE_PREFIX) &&
    !line.includes("node_modules")
  );
}

function isAllowedAppFrame(
  functionName: string | undefined,
  file: string | undefined,
): file is string {
  return (
    (functionName?.length ?? 0) <= MAX_FUNCTION_NAME_LENGTH &&
    file != null &&
    file.length <= MAX_FILE_PATH_LENGTH &&
    !file.includes("..")
  );
}

function extractFunctionName(line: string): string | undefined {
  return FUNCTION_NAME_PATTERN.exec(line)?.groups?.["functionName"];
}

function parseAppFrame(line: string): AppFrame | undefined {
  if (!isCandidateFrameLine(line)) {
    return undefined;
  }
  const match = APP_LOCATION_PATTERN.exec(line);
  if (match?.groups == null) {
    return undefined;
  }
  const { column, file, line: lineNumber } = match.groups;
  const functionName = extractFunctionName(line);
  if (
    lineNumber == null ||
    column == null ||
    !isAllowedAppFrame(functionName, file)
  ) {
    return undefined;
  }
  return {
    function: functionName ?? "anonymous",
    file,
    line: Number(lineNumber),
    column: Number(column),
  };
}

function extractAppFrames(body: string): AppFrame[] {
  const frames: AppFrame[] = [];
  for (const line of body.split("\n")) {
    const frame = parseAppFrame(line);
    if (frame == null) {
      continue;
    }
    frames.push(frame);
    if (frames.length === FRAME_LIMIT) {
      break;
    }
  }
  return frames;
}

function readDefect(value: unknown) {
  if (!(value instanceof Error)) {
    return createEmptyDefect("NonError");
  }
  const errorClass = ALLOWED_ERROR_CLASSES.has(value.name)
    ? value.name
    : "Error";
  // Read stack before message so a getter cannot return a different message when stack is materialized,
  // then strip the exact header including the complete multi-line message so forged frames cannot survive.
  const { stack } = value;
  const { message } = value;
  const body =
    typeof stack === "string" && typeof message === "string"
      ? stripStackHeader(stack, message)
      : undefined;
  const frames = body == null ? [] : extractAppFrames(body);
  return { error_class: errorClass, frames };
}

export function describeDefect(value: unknown) {
  return Result.getOrElse(
    Result.try(() => readDefect(value)),
    () => createEmptyDefect("Error"),
  );
}
