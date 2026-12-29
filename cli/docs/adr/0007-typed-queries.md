# Generate typed SQL access

Status: Planned for the main module

Use sqlc instead of an ORM. Enforce the [database access boundary](../conventions.md#database-access) in CI.

Reason: keep SQL explicit, align Go types with the schema and prevent callers bypassing parameterized methods.
