# CLI and backend guide

This Go service provides recovery commands, an internal capture relay and the HTTP health service.

- Start with the [root guide](../AGENTS.md) and [Go conventions](docs/conventions.md). Use [Taskfile.yml](Taskfile.yml) for commands.
- Check [current architecture](docs/architecture.md) for dispatch, recovery limits and telemetry. For relay changes read the [capture contract](docs/capture-contract.md), including its conformance rules.
- Check [service requirements](docs/nfr/requirements.md) and [decisions](docs/adr/) before changing limits or architecture. See the [SQLite probe](scripts/sqlite-probe/README.md) for the separate experiment.
