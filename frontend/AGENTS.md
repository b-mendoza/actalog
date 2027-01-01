# Frontend agent guide

The frontend serves the public landing page and a tRPC proxy to the Go backend.

- Before edits, read the [root guide](../AGENTS.md) and [shared conventions](../docs/agent/conventions.md). For frontend changes, generic constraints or conflicting patterns, read [frontend conventions](docs/agent/conventions.md). For loaders and client access, read [route data](docs/agent/conventions.md#route-data).
- For runtime limits and server boundaries, read [architecture](docs/architecture.md), [requirements](docs/nfr/runtime.md) and [decisions](docs/adr/). For tracking changes, read [landing analytics](docs/landing-analytics.md).
- For tooling, check [known issues](docs/known-issues.md), [lint limits](eslint-plugin-actalog/README.md#known-limitations) and [tool ownership](docs/architecture.md#testing-and-tooling). For missing or mismatched Node or pnpm versions, see the [setup script](scripts/setup-node.sh) and [manifest](package.json).
- In `frontend/`, run `pnpm run lint` and `pnpm run test`. Browser checks use the production container: run `pnpm run e2e:up`, `pnpm run test:e2e` and `pnpm run e2e:down`.
- Before you write or review Solid code, read `node_modules/solid-js/skills/solid-2.0/SKILL.md`. Solid 2 differs from React and from Solid 1. For exact signatures, use the `solid-2.0-cheatsheet` skill in the same directory.
- When a Solid diagnostic code appears in tests or development, look up the code in `node_modules/solid-js/skills/reactivity-diagnostics/SKILL.md`, apply the repair, and rerun `pnpm run test --project client <path>`. Do not suppress or hide diagnostics.
