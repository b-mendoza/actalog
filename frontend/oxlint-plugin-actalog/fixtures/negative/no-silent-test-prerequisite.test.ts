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

declare const missing: boolean;
declare const prepare: () => void;

test("returns for a sequence guard", () => {
  if ((prepare(), missing)) return;
});
