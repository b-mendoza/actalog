For `frontend/src/**`, apply the [frontend conventions](../../docs/conventions.md). Block violations of [server URL ownership](../../docs/conventions.md#server-code) and [client-safe errors](../../docs/conventions.md#errors-and-asynchronous-code).

Check [browser tests](../../e2e/) for HTTP route request and response assertions and changes to requests sent by the browser. Check colocated component and client unit tests, and `*.server.test.ts` for server modules and middleware. For [start](../start.ts), check [its server test](../start.mod.server.test.ts).
