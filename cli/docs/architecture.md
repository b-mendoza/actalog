# Current backend architecture

> **Factual reference.** This file describes the current code. The code is the source of truth. Update this file when the code changes.

The backend runs local recovery commands and a Go HTTP service with one health route. `main.go` defines the route and logs response-write errors.

## Internal package layout

| Package | Responsibility |
| --- | --- |
| `httpx` | Provides CORS and request logging middleware. |
| `bindings` | Validates browser analytics headers. Attaches browser IDs to each request context. |
| `telemetry` | Connects events, slog exceptions, and OpenTelemetry logs to PostHog US Cloud. Owns the clients and bounds shutdown waits. |
| `config` | Reads and validates service and PostHog settings before HTTP startup. |
| `snapshot` | Captures local Git state in retained objects and restores HEAD, index, and raw work-tree files. |
| `pgsnapshot` | Copies local Postgres databases, saves local records, and restores the target from a retained copy. |

## Tooling layout

Each `lint/` package except `lint/cmd/analyzers` provides one Go analyzer.

| Package | Responsibility |
| --- | --- |
| `lint/httpclienttimeout` | Reports production HTTP clients without an overall timeout. |
| `lint/nodeferfunclit` | Reports deferred calls of function literals. |
| `lint/noemptyinterface` | Reports `any`, literal empty interfaces, and named types or aliases that resolve to empty interfaces in application code. |
| `lint/noerrortextresponse` | Reports error text in calls that write HTTP responses. |
| `lint/nohiddentestsignal` | Reports test skips and `time.Sleep` calls in Go test files. |
| `lint/nolocalfunclit` | Reports function literals stored in plain variables. |
| `lint/nonillogger` | Reports nil checks on `*slog.Logger` values. |
| `lint/nopanicvalue` | Reports uses of recovered panic values except discarding them, nil comparisons, and repeated panics. |
| `lint/nopartialrecordassert` | Reports testify `Contains` and `NotContains` checks on slices or arrays of structs in Go test files. |
| `lint/notestpackagevar` | Reports test code that writes package variables. |
| `lint/nourltext` | Reports HTTP URLs built by a nonconstant text join or a `fmt.Sprintf` format. |
| `lint/cmd/analyzers` | Runs all eleven analyzers on the service root and all packages under `internal/`. Its test runs each analyzer against its own test data. |

Stock `golangci-lint` checks all packages, including analyzer code. The module owns Task, lefthook, and the lint tools as Go tools. [Taskfile.yml](../Taskfile.yml) defines the commands. The `go` directive in `go.mod` sets the minimum required Go version. See [Git hooks](../../docs/architecture.md#git-hooks).

## HTTP API

The server registers `GET /api/health`. It returns HTTP `200 OK`, `Content-Type: application/json`, and `{"status":"reachable"}` with a final newline. The response confirms HTTP reachability. It does not check external services.

CORS middleware handles preflight requests. Request logging records the method, path, status, byte count, and duration. Start records also include the client address and User-Agent. Request logging does not record request or response bodies. It records that a panic occurred, then raises the panic again without logging its value.

## Runtime

`main.go` dispatches local Git and Postgres recovery commands before HTTP startup.
These commands return JSON on stdout and exit with code 0 or 1.
They do not load HTTP configuration or create telemetry clients.
With no arguments, the process starts the HTTP service.

The HTTP service uses the shell environment. It has no `.env` loader. [config.go](../internal/config/config.go) defines and validates backend settings.

- HTTP startup configures JSON slog logging and calls `config.Load()` before it creates telemetry clients.
- `run` passes the telemetry logger to `newServer`.
- `newServer` registers the health handler. It attaches request bindings before request logging, CORS, and routing. Error logs can use the validated browser IDs.
- `runHTTPServer` starts the HTTP server in a goroutine. It waits for a server result or context cancellation.
- The server uses a five-second read-header timeout. It performs a graceful shutdown on SIGINT or SIGTERM with a ten-second timeout.
- After the HTTP server stops, telemetry closes the PostHog client and the OpenTelemetry logger provider.
- [Dockerfile](../Dockerfile) builds and runs the service.

## PostHog telemetry

[telemetry.go](../internal/telemetry/telemetry.go) creates both telemetry clients at startup. Telemetry is on by default and requires a valid project token.

The runtime keeps stdout JSON logging at Info level and higher. Only records sent through `runtime.Logger` enter the remote log handlers. Those handlers send all log levels to PostHog Logs. They also send Error-level records and higher as exceptions. The global slog logger stays local. Export and event queue errors stay local to prevent an export loop.

Request bindings validate `X-POSTHOG-DISTINCT-ID` and `X-POSTHOG-SESSION-ID`. Each ID must contain only printable ASCII characters and have at most 200 bytes. Invalid or absent headers become empty IDs. They do not fail the request.

`newRecorder` remains a tested event adapter. It reads browser IDs from request bindings. An absent distinct ID skips the event. The runtime does not create or inject this adapter. The health handler does not emit product events. Events and exceptions disable person-profile creation. Exceptions use the service name when the distinct ID is absent. Exception text can include response-write errors.

Delivery is best effort. Each telemetry client has its own five-second shutdown limit.
