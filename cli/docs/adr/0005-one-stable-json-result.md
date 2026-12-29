# Return one stable JSON result

## Status

Accepted

## Context

Agents must not need to parse prose to choose the next action.

## Decision

Return one stable JSON result on writable stdout for `snapshot`, `rollback`, `pg snapshot`, `pg rollback` and CLI usage results.

## Consequences

Clients use error codes and structured next actions. Never execute `next.message`.
