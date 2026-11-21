import { test } from "vitest";

test.each([false])("returns from a parameterized test", () => {
  const ready = false;
  // eslint-disable-next-line actalog/no-silent-test-prerequisite -- silentPrerequisiteGuard `expect(ready).toBeTruthy()`
  if (!ready) return;
});

test("returns for a missing value", () => {
  const value: string | undefined = undefined;
  if (value === undefined) {
    // eslint-disable-next-line actalog/no-silent-test-prerequisite -- silentPrerequisiteGuard `expect(value === undefined).toBeFalsy()`
    return;
  }
});

test("returns for an error", () => {
  const value: unknown = new Error("failure");
  // eslint-disable-next-line actalog/no-silent-test-prerequisite -- silentPrerequisiteGuard `expect.assert(!(value instanceof Error))`
  if (value instanceof Error) return;
});

test("returns for a non-error", () => {
  const value: unknown = "value";
  // eslint-disable-next-line actalog/no-silent-test-prerequisite -- silentPrerequisiteGuard `expect.assert(value instanceof Error)`
  if (!(value instanceof Error)) return;
});

declare const value: unknown;
declare const first: unknown;
declare const second: unknown;
declare const missing: boolean;
declare const prepare: () => void;
declare const record: { value: unknown };

test("returns for a sequence guard", () => {
  // eslint-disable-next-line actalog/no-silent-test-prerequisite -- silentPrerequisiteGuard `expect((prepare(), missing)).toBeFalsy()`
  if ((prepare(), missing)) return;
});

test("returns for a non-array", () => {
  // eslint-disable-next-line actalog/no-silent-test-prerequisite -- silentPrerequisiteGuard `expect.assert(Array.isArray(value))`
  if (!(value instanceof Array)) return;
});

test("returns for a non-string", () => {
  // eslint-disable-next-line actalog/no-silent-test-prerequisite -- silentPrerequisiteGuard `expect.assert(typeof value === "string")`
  if (!(value instanceof String)) return;
});

test("returns for a function", () => {
  // eslint-disable-next-line actalog/no-silent-test-prerequisite -- silentPrerequisiteGuard `expect.assert(typeof value !== "function")`
  if (value instanceof Function) return;
});

test("returns for a number", () => {
  // eslint-disable-next-line actalog/no-silent-test-prerequisite -- silentPrerequisiteGuard `expect.assert(typeof value !== "number")`
  if (value instanceof Number) return;
});

test("returns for a boolean", () => {
  // eslint-disable-next-line actalog/no-silent-test-prerequisite -- silentPrerequisiteGuard `expect.assert(typeof value !== "boolean")`
  if (value instanceof Boolean) return;
});

test("returns for a bigint", () => {
  // eslint-disable-next-line actalog/no-silent-test-prerequisite -- silentPrerequisiteGuard `expect.assert(typeof value !== "bigint")`
  if (value instanceof BigInt) return;
});

test("returns for a symbol", () => {
  // eslint-disable-next-line actalog/no-silent-test-prerequisite -- silentPrerequisiteGuard `expect.assert(typeof value !== "symbol")`
  if (value instanceof Symbol) return;
});

test("returns for a grouped typeof operand", () => {
  // eslint-disable-next-line actalog/no-silent-test-prerequisite -- silentPrerequisiteGuard `expect.assert(typeof (first ?? second) !== "string")`
  if ((first ?? second) instanceof String) return;
});

test("returns for a grouped array operand", () => {
  // eslint-disable-next-line actalog/no-silent-test-prerequisite -- silentPrerequisiteGuard `expect.assert(!Array.isArray((prepare(), value)))`
  if ((prepare(), value) instanceof Array) return;
});

test("returns for a member operand", () => {
  // eslint-disable-next-line actalog/no-silent-test-prerequisite -- silentPrerequisiteGuard `expect.assert(typeof record.value !== "string")`
  if (record.value instanceof String) return;
});

import * as v from "vitest";
declare const ready: boolean;
v.test("returns from a namespace test", () => {
  // eslint-disable-next-line actalog/no-silent-test-prerequisite -- silentPrerequisiteGuard `expect(ready).toBeTruthy()`
  if (!ready) return;
});
v.it.each([false])("returns from a namespace chain", () => {
  // eslint-disable-next-line actalog/no-silent-test-prerequisite -- silentPrerequisiteGuard `expect(ready).toBeTruthy()`
  if (!ready) return;
});
