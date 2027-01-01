# Use Go and TypeScript with Solid 2

## Status

Accepted for the first release, subject to change.

## Context

The stack must support a fast CLI, solid SQL parsing and easy distribution on macOS and Linux. The frontend stack must give developers and agents actionable reactivity diagnostics and repair guidance during tests and development.

## Decision

Go for the CLI and backend. TypeScript and Solid 2 for the frontend, because Solid 2 dev builds emit structured reactivity diagnostics paired with a local repair guide.

## Consequences

The stack choice can change. The frontend depends on release-candidate TanStack Solid and Solid Testing Library packages until their stable releases land.
