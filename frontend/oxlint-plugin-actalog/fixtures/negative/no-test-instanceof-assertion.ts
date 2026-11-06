declare function expect(value: unknown, other?: unknown): void;
declare const input: unknown;
expect(input instanceof Error);
expect("other", input instanceof Error);
expect(input instanceof Error, input instanceof TypeError);
