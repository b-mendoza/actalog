declare const input: unknown;
// @ts-expect-error TS2304: The fixture checks an unresolved global expect call.
expect(input instanceof Error);

import { expect as check } from "vitest";
import * as v from "vitest";
import { expect as bridgedExpect } from "../support/reexports.ts";
check(input instanceof Error);
v.expect(input instanceof Error);
bridgedExpect(input instanceof Error);
