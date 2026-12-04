import type { Result } from "neverthrow";

import { AsyncOperation as Operation } from "../support/neverthrow.ts";

const fallbackMethod = "unwrapOr";

declare const result: Result<string, Error>;
result.match(String, String);
result[fallbackMethod]("");
result._unsafeUnwrap();
result._unsafeUnwrapErr();

const pending = Operation.fromSafePromise(Promise.resolve("value"));
pending.match(String, String);
pending.unwrapOr("");
// @ts-expect-error TS2339: ResultAsync does not declare this method.
pending._unsafeUnwrap();
// @ts-expect-error TS2339: ResultAsync does not declare this method.
pending._unsafeUnwrapErr();
