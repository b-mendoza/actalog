# Use sqlc for database access

## Status

Accepted, planned for the main module. The raw-SQL CI ban is not implemented.

## Context

Keep SQL explicit and Go types consistent with the schema.

## Decision

Use sqlc, not an ORM. Write each query in a `.sql` file. Pass input values as query parameters. Call the typed Go methods that sqlc generates. This keeps SQL explicit and Go types consistent with the schema.

## Consequences

The enforcement decision is to use gosec G201 and G202 and to make CI reject raw SQL outside the generated package. Use forbidigo for Exec, Query, QueryRow, ExecContext, QueryContext and QueryRowContext on pgx and database/sql handles. Exempt only the Postgres recovery demo in cli/internal/pgsnapshot. Its database names change at runtime. The separate SQLite probe is not evidence of enforcement in the main module.
