declare function expect(value: unknown): { toBe(expected: boolean): void };
declare const input: unknown;
expect(input instanceof Error);

import { expect as check } from "vitest";
import * as v from "vitest";
check(input instanceof Error);
v.expect(input instanceof Error);
