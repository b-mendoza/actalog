declare function expect(value: unknown): { toBe(expected: boolean): void };
declare const input: unknown;
expect(input instanceof Error);
expect(input instanceof Error).toBe(false);
