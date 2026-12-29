# Use native Git objects for snapshots

## Status

Accepted

## Context

Reuse Git's tested behavior.

## Decision

Use native Git stash objects, refs and bundles instead of custom snapshot trees. Honor Git defaults: exclude ignored untracked files but keep tracked files in scope.

## Consequences

A bundle can require commits from a remote.
