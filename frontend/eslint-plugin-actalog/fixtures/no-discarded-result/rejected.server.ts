import {
  ok,
  ok as success,
  okAsync,
  Result,
  ResultAsync,
  ResultAsync as AsyncResult,
  safeTry,
} from "neverthrow";
import * as results from "neverthrow";

const load = () => Promise.resolve("value");
const read = () => "value";
const mapFailure = (cause: unknown) => new Error(String(cause));

// eslint-disable-next-line actalog/no-discarded-result -- discardedResult `ResultAsync.fromSafePromise`
ResultAsync.fromSafePromise(load());
// eslint-disable-next-line actalog/no-discarded-result -- discardedResult `Result.fromThrowable`
Result.fromThrowable(read, mapFailure)();
// eslint-disable-next-line actalog/no-discarded-result -- discardedResult `ResultAsync.fromThrowable`
ResultAsync.fromThrowable(load, mapFailure)();
// eslint-disable-next-line actalog/no-discarded-result -- discardedResult `safeTry`
safeTry(function* () {
  return ok("value");
});
// eslint-disable-next-line actalog/no-discarded-result -- discardedResult `Result.combine`
Result.combine([ok("value")]);
// eslint-disable-next-line actalog/no-discarded-result -- discardedResult `AsyncResult.fromPromise`
await AsyncResult.fromPromise(load(), mapFailure);
// eslint-disable-next-line actalog/no-discarded-result -- discardedResult `success`
void success("value").map(read).mapErr(mapFailure);
// eslint-disable-next-line actalog/no-discarded-result -- discardedResult `results.ResultAsync.combine`
await results.ResultAsync.combine([okAsync("value")]);
