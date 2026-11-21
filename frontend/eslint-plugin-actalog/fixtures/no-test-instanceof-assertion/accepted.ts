declare const expect: {
  (value: unknown): void;
  assert(value: unknown): void;
};
declare const input: unknown;
expect.assert(input instanceof Error);
expect(typeof input === "string");

declare function verify(value: unknown): void;
verify(input instanceof Error);
