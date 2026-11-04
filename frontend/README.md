# Actalog frontend

The TanStack Start application serves the public Actalog landing and the tRPC proxy to the Go backend. The index loader supplies the analytics configuration with the landing data. The landing starts cookieless PostHog analytics after idle time when capture is enabled and the host is authorized. The browser tRPC client and `TRPCProvider` remain available but the landing does not use them. The request-scoped telemetry client forwards PostHog headers. Development tools stay in development builds.

The landing is a first baseline. When `EARLY_ACCESS_ENDPOINT` is set, the waitlist and design-partner forms send each submission to that endpoint. When it is empty, the page hides the forms. See [the landing reference](docs/landing.md) for details.

See [package.json](package.json) for the available scripts. See [the architecture reference](docs/architecture.md) for the current code, [the landing reference](docs/landing.md) for the public page, and [the conventions](docs/conventions.md) for the chosen patterns.
