import { expect, test } from "vitest";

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

declare const missing: boolean;
declare const prepare: () => void;

test("asserts a sequence guard", () => {
  expect((prepare(), missing)).toBeFalsy();
});
