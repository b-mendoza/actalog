# Backend decided conventions

This file records the backend's chosen patterns and their reasons.
Follow these conventions in new and changed code.
Report code that disagrees with a convention. Do not copy that pattern.

## Response-write errors

- Log response-write errors in the handler. The handler owns the request context and logger.

## Cleanup

- When cleanup can fail, call the operation body from an outer function, then run cleanup. Use `errors.Join` to retain both errors if cleanup fails. A cleanup failure must not hide the body failure.

## Tests

- Compare the full ordered log-record list with `require.Equal`. This rejects extra records and changes in record order. Capture only the fields that the test checks.

- Test endpoint responses through the real handler. Keep each endpoint and its payload type explicit instead of selecting them with an enum or boolean. Helper-only tests do not cover endpoint wiring.
- Inject a short timeout and coordinate goroutines with channels. Use deadlines to detect a stuck test, not to prove that work finishes at a particular speed. Machine load must not decide correctness.
- Test one invalid input at a time and assert public results and effects. Do not assert struct field counts or names. Validation order and struct layout are not public contracts.

## Telemetry wiring

- Keep only `main()` in `main.go`. Write the telemetry factory inline at the `newTelemetry` field. Lint permits the telemetry import in `main.go`, so lint cannot reject a function that is added to this file.

Do not declare a named factory that other functions can call:

```go
func healthFactory(ctx context.Context, token string, logger *slog.Logger) (healthRuntime, error) {
	runtime, err := telemetry.New(ctx, token, logger)
	// ...
}
```

Write the factory at the field in `main()`:

```go
code := dispatch(ctx, os.Args[1:], os.Stdout, startupDependencies{
	newTelemetry: func(ctx context.Context, token string, logger *slog.Logger) (healthRuntime, error) {
		runtime, err := telemetry.New(ctx, token, logger)
		// ...
	},
	runHTTP: runHTTPServer,
})
```
