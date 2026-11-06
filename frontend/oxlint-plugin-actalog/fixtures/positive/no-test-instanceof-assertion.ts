declare const expect: {
  (value: unknown, other?: unknown): void;
  assert(value: unknown): void;
};
declare const input: unknown;
expect.assert(input instanceof Error);
expect(!(input instanceof Error));
expect(input instanceof Error && true);
const check = expect;
check(input instanceof Error);
expect((input instanceof Error) as boolean);
