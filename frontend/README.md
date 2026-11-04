# Actalog frontend

The TanStack Start application serves the public Actalog landing and the tRPC proxy to the Go backend. The landing starts cookieless PostHog analytics after idle time when a project token is set. The server still forwards telemetry headers. Development tools stay in development builds.

The landing is a first baseline. When `EARLY_ACCESS_ENDPOINT` is set, the waitlist and design-partner forms send each submission to that endpoint. When it is empty, the page hides the forms. See [the landing reference](docs/landing.md) for details.

See [package.json](package.json) for the available scripts. See [the architecture reference](docs/architecture.md) for the current code, [the landing reference](docs/landing.md) for the public page, and [the conventions](docs/conventions.md) for the chosen patterns.
