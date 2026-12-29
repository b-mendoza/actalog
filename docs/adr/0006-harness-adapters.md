# Use a common harness adapter interface

## Status

Accepted, planned.

## Context

Hooks are enforced. An agent must opt in to use or call an MCP server.

## Decision

Use one integration interface whether or not a harness has hooks. Give each harness an adapter. Use native Claude Code hooks, one-time setup and one shared private Unix path to the relay.

## Consequences

Normal launch commands stay unchanged. An adapter for a harness without hooks can later use an MCP proxy. See [First release](../product-decisions.md#first-release).
