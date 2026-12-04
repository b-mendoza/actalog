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

export function localExpect() {
  type SelfCallable = { (b: boolean): void; child: SelfCallable };
  // @ts-expect-error TS2448: The fixture checks self-referential alias recursion.
  const cycle: SelfCallable = cycle.child;
  cycle(input instanceof Error);
}
