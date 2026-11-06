import { expectTypeOf } from "vitest";
import { expectTypeOf as assertType } from "vitest";
import * as vitest from "vitest";
import { "expectTypeOf" as stringName } from "vitest";
export { expectTypeOf as reExported } from "vitest";
export { "expectTypeOf" as literalExport } from "vitest";
export * from "vitest";
export * as namespaceExport from "vitest";
export { expectTypeOf, assertType, vitest, stringName };
