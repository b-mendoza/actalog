import {
  expect as expectTypeOf,
  type expectTypeOf as TypeAssertion,
} from "vitest";
import type * as TypeNamespace from "vitest";
export type { expectTypeOf as ExportedType } from "vitest";
export { type expectTypeOf as InlineType, expect } from "vitest";
export type * from "vitest";
export { strictEqual as expectTypeOf } from "node:assert";
export { expectTypeOf as runtimeExpect };
export type { TypeAssertion, TypeNamespace };
