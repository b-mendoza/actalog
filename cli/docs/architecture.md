# Current backend architecture

> **Factual reference.** This file describes the current code. The code is the source of truth. Update this file when the code changes.

The backend is a Go HTTP service with one health route.

## Internal package layout

| Package | Responsibility |
| --- | --- |
| `handler` | Returns the health response and logs response-write errors. |
| `httpx` | Provides CORS, request logging, and JSON error responses. The `httpx/header` and `httpx/mediatype` subpackages define HTTP constants. |
| `bindings` | Validates browser analytics headers. Attaches browser IDs and an event callback to each request context. |
| `telemetry` | Connects events, slog exceptions, and OpenTelemetry logs to PostHog US Cloud. Owns the clients and bounds shutdown waits. |
| `config` | Reads and validates service and PostHog settings before startup. |

## Tooling layout

Each `lint/` package except `lint/cmd/analyzers` provides one Go analyzer.

| Package | Responsibility |
| --- | --- |
| `lint/httpclienttimeout` | Reports an `http.Client` without `Timeout` in a non-test file. |
| `lint/nodeferfunclit` | Reports a `defer` statement that calls a function literal. |
| `lint/noemptyinterface` | Reports `any`, literal empty interfaces, and named types or aliases that resolve to empty interfaces. |
| `lint/noerrortextresponse` | Reports an `Error()` call in the arguments of a call that takes or acts on an `http.ResponseWriter`. |
| `lint/nohiddentestsignal` | Reports test skips and `time.Sleep` calls in Go test files. |
| `lint/nolocalfunclit` | Reports a function literal bound to a plain variable name. |
| `lint/nonillogger` | Reports a comparison of a `*slog.Logger` value with `nil`. |
| `lint/nopanicvalue` | Reports a recovered panic value used for anything except a `nil` comparison or a repeated `panic`. |
| `lint/nopartialrecordassert` | Reports testify `Contains` and `NotContains` checks on slices or arrays of structs in Go test files. |
| `lint/notestpackagevar` | Reports a write to a same-package package variable in a Go test file. |
| `lint/nourltext` | Reports a text join or `fmt.Sprintf` format that starts with an HTTP URL scheme. |
| `lint/cmd/analyzers` | Runs all analyzers on application packages. The lint targets select the service root and all packages under `internal/`. |

Stock `golangci-lint` checks all packages, including analyzer code. The module owns Task, lefthook, and the lint tools as Go tools. [Taskfile.yml](../Taskfile.yml) defines the commands. The `go` directive in `go.mod` pins the required Go version. See [Git hooks](../../docs/architecture.md#git-hooks).

## HTTP API

The server registers `GET /api/health`. It returns HTTP `200 OK`, `Content-Type: application/json`, and `{"status":"reachable"}` with a final newline. The response confirms HTTP reachability. It does not check external services.

CORS middleware handles preflight requests. Request logging records the method, path, status, byte count, and duration. Start records also include the client address and User-Agent. Request logging does not record request or response bodies. It records that a panic occurred, then raises the panic again without logging its value.

## Runtime

The process uses the shell environment. It has no `.env` loader. [config.go](../internal/config/config.go) defines and validates backend settings.

- `main.go` configures JSON slog logging and calls `config.Load()` before it creates telemetry clients.
- `run` passes the telemetry logger and event callback to `newServer`.
- `newServer` creates one health handler. It attaches request bindings before request logging and routing. Error logs can use the validated browser IDs.
- The server uses a five-second read-header timeout. It performs a graceful shutdown on SIGINT or SIGTERM with a ten-second timeout.
- After the HTTP server stops, telemetry closes the PostHog client and the OpenTelemetry logger provider.
- [Dockerfile](../Dockerfile) builds and runs the service.

## PostHog telemetry

[telemetry.go](../internal/telemetry/telemetry.go) creates both telemetry clients at startup. Telemetry is on by default and requires a valid project token.

The runtime keeps stdout JSON logging at Info level and higher. Only records sent through `runtime.Logger` enter the remote log handlers. Those handlers send all log levels to PostHog Logs. They also send Error-level records and higher as exceptions. The global slog logger stays local. Export and event queue errors stay local to prevent an export loop.

Request bindings validate `X-POSTHOG-DISTINCT-ID` and `X-POSTHOG-SESSION-ID`. Each ID must contain only printable ASCII characters and have at most 200 bytes. Invalid or absent headers become empty IDs. They do not fail the request.

The event callback reads browser IDs from request bindings. An absent distinct ID skips the event. The health handler does not emit product events. Events and exceptions disable person-profile creation. Exceptions use the service name when the distinct ID is absent. Exception text can include response-write errors.

Delivery is best effort. Each telemetry client has its own five-second shutdown limit.
