# Bound and validate capture frames

## Status

Provisional, implemented.

## Context

Bound reads before allocation and avoid ambiguous decoding.

## Decision

- **Length-prefixed JSON.** The prefix gives a bounded read before allocation. JSON keeps the wire readable and uses the Go standard library.
- **Pre-checks before `encoding/json`.** The standard decoder keeps the last repeated key, matches keys without case, and accepts `null` for a plain field. Pre-checks reject these cases. The standard library package `encoding/json/v2` requires the `goexperiment.jsonv2` build tag, so the contract does not use it.
- **Relay-issued identifiers.** Only the relay issues task IDs, binding IDs, bootstrap keys, and session-record IDs. This keeps one authority.
- **Strict variants.** Each event type has one shape, so a client cannot send an event that two relay versions read differently.
- **UTC times and lowercase UUIDs.** One text form per value removes equal-value ambiguity.

## Consequences

Keep the [wire contract and fixtures](../capture-contract.md#version-and-conformance) in sync.
