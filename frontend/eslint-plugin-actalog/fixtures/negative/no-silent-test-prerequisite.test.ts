import { test } from "vitest";

test.each([false])("returns from a parameterized test", () => {
  const ready = false;
  if (!ready) return;
});

test("returns for a missing value", () => {
  const value: string | undefined = undefined;
  if (value === undefined) {
    return;
  }
});

test("returns for an error", () => {
  const value: unknown = new Error("failure");
  if (value instanceof Error) return;
});

test("returns for a non-error", () => {
  const value: unknown = "value";
  if (!(value instanceof Error)) return;
});

declare const value: unknown;
declare const first: unknown;
declare const second: unknown;
declare const missing: boolean;
declare const prepare: () => void;
declare const record: { value: unknown };

test("returns for a sequence guard", () => {
  if ((prepare(), missing)) return;
});

test("returns for an array", () => {
  if (value instanceof Array) return;
});

test("returns for a non-array", () => {
  if (!(value instanceof Array)) return;
});

test("returns for a string", () => {
  if (value instanceof String) return;
});

test("returns for a non-string", () => {
  if (!(value instanceof String)) return;
});

test("returns for a function", () => {
  if (value instanceof Function) return;
});

test("returns for a number", () => {
  if (value instanceof Number) return;
});

test("returns for a boolean", () => {
  if (value instanceof Boolean) return;
});

test("returns for a bigint", () => {
  if (value instanceof BigInt) return;
});

test("returns for a symbol", () => {
  if (value instanceof Symbol) return;
});

test("returns for a grouped typeof operand", () => {
  if ((first ?? second) instanceof String) return;
});

test("returns for a grouped array operand", () => {
  if ((prepare(), value) instanceof Array) return;
});

test("returns for a member operand", () => {
  if (record.value instanceof String) return;
});

import * as v from "vitest";
import * as bridge from "../support/reexports.ts";
import { test as bridgedTest } from "../support/reexports.ts";
declare const ready: boolean;
v.test("returns from a namespace test", () => {
  if (!ready) return;
});
v.it.each([false])("returns from a namespace chain", () => {
  if (!ready) return;
});
const spec = test;
spec("returns from a local alias", () => {
  if (!ready) return;
});
bridgedTest("returns from a re-exported test", () => {
  if (!ready) return;
});
bridge.it("returns from a re-exported namespace", () => {
  if (!ready) return;
});

const check = test.each([false]);
check("returns from an aliased parameterized test", (ready) => {
  if (!ready) return;
});

const each = bridge.it.each;
const bridgedCheck = each([false]);
bridgedCheck("returns through an alias at each chain step", (ready) => {
  if (!ready) return;
});
