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

const check = test.each(["/health"]);
check("asserts the endpoint in an aliased parameterized test", (url) => {
  expect(url).toBeTruthy();
  expect(url).toBe("/health");
});

const localTest = {
  each:
    (values: boolean[]) =>
    (_name: string, callback: (ready: boolean) => void) =>
      values.forEach(callback),
};
const localCheck = localTest.each([false]);
localCheck("aliased local chain is not Vitest", (ready) => {
  if (!ready) return;
});

let mutableCheck = test.each([false]);
mutableCheck("does not follow mutable registrations", (ready) => {
  if (!ready) return;
});
mutableCheck = test.each([true]);

const storedCallback = (url: string) => {
  if (!url) return;
};
check("does not follow stored callbacks", storedCallback);

const buildCheck = () => test.each([false]);
const helperCheck = buildCheck();
helperCheck("does not follow helper results", (ready) => {
  if (!ready) return;
});
