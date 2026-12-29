# Backend agent guide

The Go backend runs snapshot and rollback commands, the private capture relay and the health service.

- Before edits, read the [root guide](../AGENTS.md) and [shared conventions](../docs/agent/conventions.md). For backend changes, including generic constraints and suppressions, read [backend conventions](docs/agent/conventions.md).
- For current behavior and runtime limits, read [architecture](docs/architecture.md), [runtime requirements](docs/nfr/runtime.md) and the relevant [decisions](docs/adr/). For relay work, read the [capture contract](docs/capture-contract.md) before changing wire values, storage or budgets.
- For analyzers, read [analyzer checks](docs/architecture.md#analyzer-checks). For the separate SQLite module, read the [probe reference](scripts/sqlite-probe/README.md). The main test task does not cover it.
- From the repository root, run `go -C cli tool task lint` and `go -C cli tool task test`. For Linux and cross-UID coverage, run `go -C cli tool task verify:linux`. See the [task manifest](Taskfile.yml) for other checks.
