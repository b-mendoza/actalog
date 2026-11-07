declare const expect: {
  (value: unknown): { not: { toBeInstanceOf(expected: typeof Error): void } };
  assert(value: unknown): void;
};
declare const input: unknown;
expect.assert(input instanceof Error);
expect(input).not.toBeInstanceOf(Error);
