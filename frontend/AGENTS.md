# Frontend guide

This TypeScript and React service serves the public landing page and proxies requests to the Go backend.

- Start with the [root guide](../AGENTS.md) and [frontend conventions](docs/conventions.md). See [Route data](docs/conventions.md#route-data) for loader waits, query reads and client access.
- Check the tool and package manager pins and commands in [package.json](package.json). Use [frontend setup](scripts/setup-node.sh) for missing or mismatched tools.
- Check [architecture](docs/architecture.md) for runtime, server boundaries and test coverage. Consult [requirements](docs/nfr/requirements.md), [decisions](docs/adr/) and [analytics privacy](docs/landing-analytics.md#privacy).
- Check [known issues](docs/known-issues/README.md) for known test, type check and lint problems. For custom lint rules, check [rule limits](eslint-plugin-actalog/README.md).
