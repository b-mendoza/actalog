# Use a random UUID as the snapshot ID

## Status

Accepted

## Context

Separate snapshot identity from Git content identity.

## Decision

Use a random UUID v4. Name the ref `refs/actalog/snapshots/<uuid>` and the bundle `<uuid>.bundle`.

## Consequences

The bundle pins the stash commit SHA for the integrity check.
