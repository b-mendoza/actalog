# Map only dependency failures

## Status

Accepted, implemented.

## Context

Keep programming errors out of dependency error mapping.

## Decision

Wrap only the dependency call in `ResultAsync.fromPromise`. Throw the mapped error at the tRPC boundary.

## Consequences

Return client-safe messages. Do not expose response bodies, service URLs, schema issues or dependency error text. See [Server code](../agent/conventions.md#server-code).
