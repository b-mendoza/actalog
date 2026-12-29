# Apply Git rollback on top of current state

## Status

Accepted

## Context

Protect current work from data loss.

## Decision

Apply on top of current state. Never move HEAD, force an overwrite or delete files to clear a conflict.

## Consequences

Git can report conflicts for the agent or user to resolve. Apply can be partial.
