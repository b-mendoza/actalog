declare function expect(value: unknown): { toBe(expected: boolean): void };
declare const input: unknown;
// eslint-disable-next-line actalog/no-test-instanceof-assertion -- policy
expect(input instanceof Error);

import { expect as check } from "vitest";
import * as v from "vitest";
// eslint-disable-next-line actalog/no-test-instanceof-assertion -- policy
check(input instanceof Error);
// eslint-disable-next-line actalog/no-test-instanceof-assertion -- policy
v.expect(input instanceof Error);
