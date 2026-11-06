declare const expect: {
  assert(value: unknown): void;
};
declare const input: unknown;
expect.assert(input instanceof Error);
