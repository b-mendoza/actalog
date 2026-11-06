import {
  expect as expectTypeOf,
  type expectTypeOf as TypeAssertion,
} from "vitest";
import type * as TypeNamespace from "vitest";
import type { expectTypeOf as TypeOnly } from "vitest";
import "vitest";
export type { expectTypeOf as ExportedType } from "vitest";
export { type expectTypeOf as InlineType, expect } from "vitest";
export type * from "vitest";
export type * as TypeExports from "vitest";
export { strictEqual as expectTypeOf } from "node:assert";
export type Captured = [
  typeof TypeAssertion,
  typeof TypeOnly,
  typeof TypeNamespace,
];
expectTypeOf(true).toBe(true);
export const dynamic = import("vitest");
