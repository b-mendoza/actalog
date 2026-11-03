# Actalog frontend

The TanStack Start application serves the public Actalog landing and the tRPC proxy to the Go backend. The landing starts cookieless PostHog analytics after idle time when a project token is set. The server still forwards telemetry headers. Development tools stay in development builds.

The landing is a first baseline. Forms are local stubs. They do not send data.

See [package.json](package.json) for the available scripts. See [the architecture reference](docs/architecture.md) for the current code, [the landing reference](docs/landing.md) for the public page, and [the conventions](docs/conventions.md) for the chosen patterns.
