# Shared conventions

## Boundary contracts

- Construct a structured value when one part of it can vary. Accept the variable part as input. Keep the fixed parts in code. Check whether construction can remove a state before you add validation for it. When construction removes an invalid state, delete its validator and rejection tests.
- Make each decision in one place. Keep an independent guard at each trust boundary, even when another layer enforces the same decision. A trust boundary can be a network edge, a process boundary, or a write to storage. One guard must still protect its boundary if another guard fails.
- Declare and validate external input before domain logic. Return an explicit error for unknown or invalid values. Do not silently coerce, default or discard them.
- A format check does not prove that a resource exists or that access is permitted. Validate an input-selected destination before you send trusted data to it.

## Third-party integrations

- Put each integration with a third-party library, API, or service behind the smallest Actalog-owned interface that meets these rules.
- Use inbound and outbound normalization layers at the interface. Keep third-party formats out of system code so you can replace the implementation without changing that code.
- Give this separation lower priority for the database engine.
- When a third-party specification is not stable, key inbound normalization by the specification version that each source reports.
- Keep each breaking change in the specification inside the normalization layer.

## Explicit use cases

Write each use case explicitly. Keep duplication at application call sites. Delete application helpers that only remove duplication. In tests, call the code under test explicitly in each test.

Each configuration loader calls the parser with its own type:

```go
// In LoadHealth:
cfg, err := env.ParseAs[Health]()

// In LoadDataDir:
cfg, err := env.ParseAs[dataDirectory]()
```

## Library first

Before you build a capability, look for a library that provides it. Check the installed dependencies first. Use a library only when it is maintained, tested, documented, and compatible with the project license and runtime limits. Build the capability yourself only when no library meets these conditions. State the reason. Do not add a library when its integration is larger than the code that it replaces.

## Custom lint messages

Make custom lint messages identify the problem, explain it, and give the fix. Do not explain how to silence or bypass the rule. Make the cause and the fix clear.

Name the problem, its effect, and the repair:

```go
const diagnosticMessage = "set a positive Timeout on this http.Client; a missing or nonpositive timeout lets a stalled response keep the request open"
```

## Failed checks and exceptions

Fix failed-check causes. Keep exceptions at the narrowest supported scope and state the reason. Do not add broad file or scope exceptions.

## Environment values and dependencies

Define and validate environment values once in the service schema. Read raw values only at the service entry boundary. Do not add later checks, defaults or fallbacks. Tests may set values to exercise the schema.

Read validated values and dependencies through request-scoped application services or explicit parameters. The frontend provides its validated environment, HTTP client and diagnostics through an Effect layer for each request. Read those services inside the program, not at module load. Never store request dependencies in mutable module-level state.

Pass the validated port from `config.Health` to the server:

```go
server := newServer(cfg.Port, runtime.logger)
```

In `runHTTPServer`, use the `logger` parameter:

```go
logger.InfoContext(ctx, "actalog listening", slog.String(logKeyAddr, server.Addr))
```

## Comments

Use a comment to explain a reason that the code cannot express, such as a constraint, a trade-off or a non-obvious invariant. Do not narrate code behavior or change history. Put change notes in the commit message.

## Fixed data in functions

Keep fixed object and array data outside the function that uses it. Give the data a constant name at module scope.

Read the module constant directly in the function when all callers use the same value. Add a parameter or prop with the named module constant as its default only when a caller or a test supplies a different value.

Keep data that depends on the call inside the function. If the function computes or changes the value, pass it in or build it for that call. Do not move a clock read or a mutable work buffer to module scope to move its enclosing literal.

If the function returns the shared value or passes it to other code, give the receiver a copy when it can change the value. Copy each nested part that the receiver can change. A new outer container does not protect shared nested values.

```ts
const ROOT_META = [{ charSet: "utf-8" }];

export const Route = createRootRouteWithContext<RouterContext>()({
  head() {
    const meta = structuredClone(ROOT_META);
    return { meta };
  },
});
```

Do not share one object if the receiver compares objects by identity or uses them as keys. Build a new object each time the function needs one, even if the object contains only fixed data. Keep only the fixed inputs at module scope. In this example with illustrative names, each call returns a separate object and nested copy:

```ts
const HEAD = { meta: [{ charSet: "utf-8" }] };
const newHead = () => structuredClone(HEAD);
```
