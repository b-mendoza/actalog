# Shared conventions

These conventions apply to every service and language. Each service conventions file adds the choices for that service.

## Explicit use cases

Write each use case explicitly. Keep duplication at application call sites. Delete application helpers that only remove duplication. In tests, call the code under test explicitly in each test.

Do not add a helper that only removes duplication:

```ts
const saveActive = (id: string) => store.save({ id, active: true });

export const addMember = (id: string) => saveActive(id);
export const restoreMember = (id: string) => saveActive(id);
```

Call the operation directly in each use case:

```ts
export const addMember = (id: string) => store.save({ id, active: true });
export const restoreMember = (id: string) => store.save({ id, active: true });
```

## Test the source

Make a test read the behavior from its source. A generated copy or a cache can supply the same behavior. Then the test passes after the source loses it. Remove the other path from the test, or break the source and confirm that the test fails.

Do not read a generated copy. It can keep a setting that the source no longer has:

```ts
test("enables strict mode", async () => {
  const settings = await readFile("generated/settings.json", "utf8");
  expect(JSON.parse(settings)).toHaveProperty("strict", true);
});
```

Read the source that owns the setting:

```ts
test("enables strict mode", async () => {
  const settings = await readFile("settings.json", "utf8");
  expect(JSON.parse(settings)).toHaveProperty("strict", true);
});
```

## Library first

Before you build a capability, look for a library that provides it. Check the installed dependencies first. Use a library only when it is maintained, tested, documented, and compatible with the project license and runtime limits. Build the capability yourself only when no library meets these conditions. State the reason. Do not add a library when its integration is larger than the code that it replaces.

Do not write a URL parser when the runtime supplies one:

```ts
const hostname = (value: string) => value.split("://")[1]?.split("/")[0];
```

```go
func hostname(value string) string {
	parts := strings.SplitN(value, "://", 2)
	if len(parts) != 2 {
		return ""
	}
	return strings.SplitN(parts[1], "/", 2)[0]
}
```

Use the runtime's URL parser:

```ts
const hostname = (value: string) => new URL(value).hostname;
```

```go
func hostname(value string) (string, error) {
	parsed, err := url.Parse(value)
	if err != nil {
		return "", err
	}
	return parsed.Hostname(), nil
}
```

## Custom lint messages

Make custom lint messages identify the problem, explain it, and give the fix. Do not explain how to silence or bypass the rule.

Do not give a message that leaves the cause and fix unclear:

```ts
const diagnosticMessage = "Invalid HTTP client.";
```

```go
const diagnosticMessage = "Invalid HTTP client."
```

Name the problem, its effect, and the repair:

```ts
const diagnosticMessage =
  "This HTTP client has no timeout. A stalled response can keep the request open. Set a positive timeout.";
```

```go
const diagnosticMessage = "This HTTP client has no timeout. A stalled response can keep the request open. Set a positive Timeout."
```

## Failed checks and exceptions

Fix failed-check causes. Keep exceptions at the narrowest supported scope and state the reason. Do not add broad file or scope exceptions.

Do not hide an unchecked failure:

```ts
import { writeFile } from "node:fs/promises";

export async function writeReport(path: string, data: string) {
  void writeFile(path, data);
}
```

```go
func writeReport(writer io.Writer, data []byte) error {
	_, _ = writer.Write(data)
	return nil
}
```

Let the caller receive the failure:

```ts
import { writeFile } from "node:fs/promises";

export async function writeReport(path: string, data: string) {
  await writeFile(path, data);
}
```

```go
func writeReport(writer io.Writer, data []byte) error {
	_, err := writer.Write(data)
	return err
}
```

## Typed test payloads

Build test request and response payloads from concrete typed contracts at each call site. Serialize there and check each error. Use raw wire literals only in dedicated wire-contract tests.

Do not replace a typed contract with raw JSON in a behavior test:

```ts
const request = new Request("https://service.invalid/early-access", {
  method: "POST",
  body: '{"email":"member@example.com","form":"waitlist","framework":"","companyWebsite":""}',
});
```

```go
body := []byte(`{"ok":true,"operation":"snapshot"}`)
recorder := httptest.NewRecorder()
_, _ = recorder.Write(body)
```

Build and serialize the typed value at the test call site:

```ts
import type { EarlyAccessInput } from "#/domains/landing/early-access-form.mod";

const payload: EarlyAccessInput = {
  email: "member@example.com",
  form: "waitlist",
  framework: "",
  companyWebsite: "",
};
const request = new Request("https://service.invalid/early-access", {
  method: "POST",
  body: JSON.stringify(payload),
});
```

```go
payload := recovery.New("snapshot")
body, err := json.Marshal(payload)
require.NoError(t, err)
recorder := httptest.NewRecorder()
_, err = recorder.Write(body)
require.NoError(t, err)
```

## Environment values

Define environment variables only in the [frontend schema](../frontend/src/shared/config/env/environment.mod.server.ts) or [backend schema](../cli/internal/config/config.go). Reject missing or invalid values there.

Read raw environment values only in frontend app-bindings middleware or in backend `config.LoadHealth()` and `config.LoadDataDir()`. Pass validated values through `getAppBindings()`, parameters, or request bindings. Add no later checks, defaults, or fallbacks.

Tests may set environment values to test schemas. Vite build constants such as `import.meta.env.DEV` and `import.meta.env.SSR` are permitted.

Do not read raw environment values or add defaults in application functions:

```ts
const siteUrl = new URL(process.env.SITE_URL ?? "http://localhost:8080").origin;
```

```go
port := os.Getenv("PORT")
if port == "" {
	port = "8080"
}
```

Use the validated frontend bindings:

```ts
const { environment } = getAppBindings();
const { SITE_URL: siteUrl } = environment;
```

Pass the validated port from `config.Health` to the server:

```go
cfg, err := config.LoadHealth()
if err != nil {
	return err
}
server := newServer(cfg.Port, runtime.logger)
```

## Dependency injection

Read dependencies through request-scoped application bindings or pass them as parameters. Do not store dependencies in mutable module-level state.

Do not use a module-level variable to select a dependency:

```ts
import type { KyInstance } from "ky";

let httpClient: KyInstance;
export const setHttpClient = (client: KyInstance) => {
  httpClient = client;
};
export const loadHealth = () => httpClient.get("/api/health");
```

```go
var logger *slog.Logger

func logStarted(ctx context.Context) {
	logger.InfoContext(ctx, "started")
}
```

Read the request's bindings or accept the dependency as a parameter:

```ts
export const loadHealth = () => {
  const { httpClient } = getAppBindings();
  return httpClient.get("/api/health");
};
```

```go
func logStarted(ctx context.Context, logger *slog.Logger) {
	logger.InfoContext(ctx, "started")
}
```

## Fixed data in functions

Keep fixed object and array data outside the function that uses it. Give the data a constant name at module scope. In Go, use a package-level `var` for a fixed slice or map. Treat it as read-only.

A static literal has content. It uses no parameter, prop, state, or other binding from an enclosing function or block. Module constants, imports, and fixed JSX can supply its values. This placement rule does not apply to empty arrays or objects.

Fixed data is an input to the function. Prefer a parameter or prop with the named module constant as its default. In Go, have the caller pass the package value. A direct read of the constant in the function body is not injection. The caller cannot supply a different value through that input.

Keep data that depends on the call inside the function. If the function computes or changes the value, pass it in or build it for that call. Do not move a clock read or a mutable work buffer to module scope to move its enclosing literal.

This preference applies to data. It does not apply to dependencies such as the React Query client and the tRPC client. Follow an existing lint rule if it requires a different pattern.

If the function returns the shared value or passes it to other code, give the receiver a copy when it can change the value. Copy each nested part that the receiver can change. A new outer container does not protect shared nested values.

Do not share one object if the receiver compares objects by identity or uses them as keys. Build a new object each time the function needs one, even if the object contains only fixed data. Keep only the fixed inputs at module scope.

Do not put fixed data in the function body:

```ts
export const labelText = (): string => ["active", "archived"].join(", ");
```

```go
func DefaultLabelText() string {
	labels := []string{"active", "archived"}
	return strings.Join(labels, ", ")
}
```

Pass the fixed data as an input:

```ts
const DEFAULT_LABELS: readonly string[] = ["active", "archived"];

export const labelText = (labels: readonly string[] = DEFAULT_LABELS): string =>
  labels.join(", ");
```

```go
var defaultLabels = []string{"active", "archived"}

func LabelText(labels []string) string {
	return strings.Join(labels, ", ")
}

func DefaultLabelText() string {
	return LabelText(defaultLabels)
}
```

Give the caller a copy when it can change the returned labels:

```ts
const DEFAULT_LABELS = ["active", "archived"];

export const copyLabels = (): string[] => structuredClone(DEFAULT_LABELS);
```

```go
var defaultLabels = []string{"active", "archived"}

func CopyLabels() []string {
	return slices.Clone(defaultLabels)
}
```

Build a label key for each call so two calls return distinct keys:

```ts
const DEFAULT_LABEL_KIND = "label";

export const newLabelKey = (kind: string = DEFAULT_LABEL_KIND) => ({ kind });
```

```go
const defaultLabelKind = "label"

type labelKey struct {
	kind string
}

func newLabelKey(kind string) *labelKey {
	return &labelKey{kind: kind}
}

func defaultLabelKey() *labelKey {
	return newLabelKey(defaultLabelKind)
}
```

## Issue titles

Start the title of each environment gap issue and each lint rule defect issue with the kind of issue and its effect in parentheses. Follow that with a colon, then the item and the problem. A fixed start lets a maintainer find these issues with one search and order them by effect.

Use these forms:

```text
Environment gap (blocks): <item> <problem>
Environment gap (limits): <item> <problem>
Lint rule defect (false negative): <rule name> <problem>
Lint rule defect (error): <rule name> <problem>
Lint rule defect (false positive): <rule name> <problem>
Lint rule defect (message): <rule name> <problem>
```

Use `blocks` when the verification step cannot run. Use `limits` when the step runs but checks less than it must.

Use `false negative` when the rule accepts code that it must reject. Use `error` when the rule stops with an error. Use `false positive` when the rule rejects correct code. Use `message` when the message does not state the problem and the fix.

When more than one value applies to an issue, use the value that comes first in the list of forms. Give the other effects in the issue.

Do not use titles that hide the kind and the effect:

```text
Browser broken
Lint check missed a problem
```

Name the kind, the effect, the item, and the problem:

```text
Environment gap (blocks): browser cannot start
Lint rule defect (false negative): no-module-scope-time accepts Date.now() in a module initializer
```
