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
