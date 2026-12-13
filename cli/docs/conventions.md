# Backend decided conventions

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

Run the corpus diff for each analyzer change. The task uses `jq` from `PATH`. In the unified diff, minus rows are base-only findings and plus rows are working-tree-only findings. Explain each added or removed finding in the review.

```shell
go -C cli tool task lint:analyzers:diff
```

Run the mutation check for each analyzer change. A survivor entry does not replace the accepted and rejected fixtures that [Test layers](../../docs/agent/testing.md#test-layers) requires. Record a reason only if the survivor does not show a missing required fixture. The check also fails for each uncovered mutant that the list does not record. Add a test that covers the line, or record the reason.

In each entry, separate `<key>`, `<sha256>`, and `<reason>` with tabs. Use `<status>:<path>:<line>:<byte column>:<type>` for `<key>`, with 1-based line and column numbers and `LIVED` or `NOT COVERED` for `<status>`. Use the SHA-256 hash of the analyzer file. Review the entry again when the hash changes, and replace the row instead of adding a new one when a line moves.

```shell
go -C cli tool task lint:mutation
```

## Empty interfaces

Do not implement a third-party interface that requires `any` in a method signature. Use the library's typed API behind an [Actalog-owned interface](../../docs/agent/code-design.md#third-party-integrations). If that is not possible, ask the owner. The owner decides each case. Add each approved signature with its reason to `allowedMethodSignatures` in the `noemptyinterface` analyzer.

For example, name the types that `readRow` accepts instead of using `[T any]`:

```go
type diskRow interface{ ~string | ~[]byte }

func readRow[T diskRow](raw []byte) T {
	return T(raw)
}
```

`func (v *value) Scan(src any) error` is a permitted signature because `sql.Scanner` requires it. `func (e *parseError) As(target any) bool` is permitted because `errors.As` requires it.

## Database access

- Use sqlc, not an ORM. Write each query in a `.sql` file. Pass input values as query parameters. Call the typed Go methods that sqlc generates. This keeps SQL explicit and Go types consistent with the schema.
- Make CI fail when Go code outside the package that sqlc generates runs raw SQL. Exclude only `cli/internal/pgsnapshot` from this rule. The Postgres recovery demo in that package builds SQL with database names that change at runtime. The demo uses that SQL to copy and restore databases on the same server.
- Enable gosec rules G201 and G202. Use forbidigo to ban `Exec`, `Query`, `QueryRow`, `ExecContext`, `QueryContext`, and `QueryRowContext` calls on pgx and `database/sql` handles outside those two packages. The ban stops Go callers from bypassing the generated methods for parameterized queries.

Declare the query in a `.sql` file:

```sql
-- name: GetWidgetName :one
SELECT name FROM widgets WHERE id = ?;
```

Call the generated method:

```go
name, err := queries.GetWidgetName(ctx, id)
```
