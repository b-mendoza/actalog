# Backend decided conventions

Suppress a warning only when it is a false alarm or something outside our code forces it. Always state the reason. Apply the [shared exception rule](../../../docs/agent/conventions.md#failed-checks-and-exceptions).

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

Write the telemetry factory inline at the `newTelemetry` field in `main()`. See [the file-level exception](../architecture.md#analyzer-checks).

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

## Analyzer changes

Run the [corpus and mutation checks](../architecture.md#analyzer-checks) for each analyzer change. A survivor reason cannot replace a required [fixture](../../../docs/agent/testing.md#test-layers). Cover an uncovered mutant or record the reason when no required fixture is missing.

## Empty interfaces

Do not implement a third-party interface that requires `any` in a method signature. Use the library's typed API behind an [Actalog-owned interface](../../../docs/agent/conventions.md#third-party-integrations). If that is not possible, ask the owner. The owner decides each case. Add each approved signature with its reason to `allowedMethodSignatures` in the `noemptyinterface` analyzer.

Constrain a generic to the types or operations the use case accepts. For example, these are the store row types:

```go
type diskRow interface {
	storeMetadata | storeCounters | storedSession | storedTask | storedBinding | storedCall | DurableResult
}
```

The reader signature is `func readRow[T diskRow](s *storeState, bucket string, key string) (T, bool)`.

The analyzer recognizes `Scan(src any) error` for a receiver that implements `sql.Scanner` when the package imports `database/sql` directly or transitively. It allows `As(target any) bool` explicitly because the interface used by `errors.As` is local to a function.

## Database access

Follow the [sqlc decision](../adr/0006-database-access.md). The raw-SQL ban is not automated.

## Fixed data

Use a read-only package variable for fixed slices and maps. Pass it as an argument only when a caller needs another value.

Example with one remedy entry and only the membership check:

```go
var gapRemedies = map[GapReason][]Remedy{
	GapCapacity: {RemedyRetry},
}

func (g Gap) valid() bool {
	return slices.Contains(gapRemedies[g.Reason], g.Remedy)
}
```
