import { expect, test } from "vitest";
import { test as bridgedTest } from "../support/reexports.ts";

const callLocalTest = (
  test: (name: string, callback: () => void) => void,
): void => {
  test("local test registration", () => {
    const prerequisite = false;
    if (!prerequisite) return;
  });
};
callLocalTest((_name, callback) => callback());

test("keeps nested helper returns local", () => {
  const prerequisite = false;
  function functionDeclaration(): void {
    if (!prerequisite) return;
  }

  functionDeclaration();
  expect(prerequisite).toBe(false);
});

test.each(["value", new Error("failure")])(
  "narrows past an error: %s",
  (value) => {
    expect.assert(!(value instanceof Error));
    expect(value.toUpperCase()).toBe("VALUE");
  },
);

test.each(["value", new Error("failure")])(
  "narrows to an error: %s",
  (value) => {
    expect.assert(value instanceof Error);
    expect(value.message).toBe("failure");
  },
);

declare const value: unknown;
declare const first: unknown;
declare const second: unknown;
declare const missing: boolean;
declare const prepare: () => void;

test("asserts a sequence guard", () => {
  expect((prepare(), missing)).toBeFalsy();
});

test("excludes an array", () => {
  expect.assert(!Array.isArray(value));
});

test("narrows to an array", () => {
  expect.assert(Array.isArray(value));
});

test("excludes a string", () => {
  expect.assert(typeof value !== "string");
});

test("narrows to a string", () => {
  expect.assert(typeof value === "string");
});

test("groups a typeof operand", () => {
  expect.assert(typeof (first ?? second) !== "string");
});

test("groups an array operand", () => {
  expect.assert(!Array.isArray((prepare(), value)));
});

const local = {
  test(_name: string, callback: () => void) {
    callback();
  },
};
local.test("local object is not Vitest", () => {
  const ready = false;
  if (!ready) return;
});
const localSpec = local.test;
localSpec("aliased local object is not Vitest", () => {
  const ready = false;
  if (!ready) return;
});
bridgedTest("re-exported test with assertion", () => {
  const ready = true;
  expect(ready).toBeTruthy();
});
