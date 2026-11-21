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

const local = {
  test(_name: string, callback: () => void) {
    callback();
  },
};
local.test("local object is not Vitest", () => {
  const ready = false;
  if (!ready) return;
});

test("allows a conditional return with a value", async () => {
  const ready = true;
  if (ready) return Promise.resolve();
});
