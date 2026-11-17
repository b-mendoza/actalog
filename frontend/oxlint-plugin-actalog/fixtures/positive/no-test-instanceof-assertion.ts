declare const expect: {
  (value: unknown): { not: { toBeInstanceOf(expected: typeof Error): void } };
  assert(value: unknown): void;
};
declare const input: unknown;
expect.assert(input instanceof Error);
expect.assert(Array.isArray(input));
expect(input).not.toBeInstanceOf(Error);

declare function verify(value: unknown): void;
verify(input instanceof Error);
