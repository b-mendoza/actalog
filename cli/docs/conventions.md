# Backend decided conventions

This file records the backend's chosen patterns and their reasons.
Follow these conventions in new and changed code.
Report code that disagrees with a convention. Do not copy that pattern.

## Failed responses and private data

- Log response-write errors in the handler. The handler owns the request context and logger.

## Cleanup

- When cleanup can fail, call the operation body from an outer function, then run cleanup. Use `errors.Join` to retain both errors if cleanup fails. A cleanup failure must not hide the body failure.

## Tests

- Test endpoint responses through the real handler. Keep each endpoint and its payload type explicit instead of selecting them with an enum or boolean. Helper-only tests do not cover endpoint wiring.
- Inject a short timeout and coordinate goroutines with channels. Use deadlines to detect a stuck test, not to prove that work finishes at a particular speed. Machine load must not decide correctness.
- Use `require.Contains` for required log records and `require.NotContains` for false-success records. Do not compare the complete ordered log slice. Extra records or a different order need not change the contract.
- Test one invalid input at a time and assert public results and effects. Do not assert struct field counts or names. Validation order and struct layout are not public contracts.
