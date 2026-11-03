# Backend decided conventions

This file records the backend's chosen patterns and their reasons.
Follow these conventions in new and changed code.
Report code that disagrees with a convention. Do not copy that pattern.

## Failed responses and private data

- Log response-write errors in the handler. The handler owns the request context and logger.

## Cleanup

- When cleanup can fail, call the operation body from an outer function, then run cleanup. Use `errors.Join` to retain both errors if cleanup fails. A cleanup failure must not hide the body failure.

## Tests

- Compare the full ordered list of log records with `require.Equal`. An exact list keeps log output deterministic and also rejects an extra false-success record. Capture each record into a test struct that has only the fields the test checks. The capture handler skips all other attributes.

For a health request, require the exact ordered record list:

```go
require.Equal(t, []serverLogRecord{
	{Message: "request started", Path: "/api/health"},
	{Message: "request completed", Path: "/api/health", Status: http.StatusOK},
}, records)
```

- Test endpoint responses through the real handler. Keep each endpoint and its payload type explicit instead of selecting them with an enum or boolean. Helper-only tests do not cover endpoint wiring.
- Inject a short timeout and coordinate goroutines with channels. Use deadlines to detect a stuck test, not to prove that work finishes at a particular speed. Machine load must not decide correctness.
- Test one invalid input at a time and assert public results and effects. Do not assert struct field counts or names. Validation order and struct layout are not public contracts.
