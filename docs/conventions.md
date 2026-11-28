# Shared conventions

These conventions apply to every service and language. Each service conventions file adds the choices for that service.

## Explicit use cases

Write each use case explicitly. Keep duplication at application call sites. Delete application helpers that only remove duplication. In tests, call the code under test explicitly in each test.

Each configuration loader calls the parser with its own type:

```go
// In LoadHealth:
cfg, err := env.ParseAs[Health]()

// In LoadDataDir:
cfg, err := env.ParseAs[dataDirectory]()
```

## Test the source

Make a test read the behavior from its source. A generated copy or a cache can supply the same behavior. Then the test passes after the source loses it. Remove the other path from the test, or break the source and confirm that the test fails.

The suite loads the source configuration. Each case checks one path:

```ts
const linter = new ESLint({
  cwd: path.join(import.meta.dirname, ".."),
  overrideConfigFile: path.join(import.meta.dirname, "..", "eslint.config.ts"),
});

expect(await linter.isPathIgnored(filePath)).toBe(true);
```

## Library first

Before you build a capability, look for a library that provides it. Check the installed dependencies first. Use a library only when it is maintained, tested, documented, and compatible with the project license and runtime limits. Build the capability yourself only when no library meets these conditions. State the reason. Do not add a library when its integration is larger than the code that it replaces.

Use the runtime's URL parser:

```ts
const ingestHost = new URL(relayRewrite.destination).hostname;
```

## Custom lint messages

Make custom lint messages identify the problem, explain it, and give the fix. Do not explain how to silence or bypass the rule. Make the cause and the fix clear.

Name the problem, its effect, and the repair:

```go
const diagnosticMessage = "set a positive Timeout on this http.Client; a missing or nonpositive timeout lets a stalled response keep the request open"
```

## Failed checks and exceptions

Fix failed-check causes. Keep exceptions at the narrowest supported scope and state the reason. Do not add broad file or scope exceptions.

Do not hide an unchecked failure. Let the caller receive the failure:

```go
_, writeErr := file.Write(data)
return errors.Join(writeErr, file.Chmod(privateMode), file.Sync(), file.Close())
```

Limit an exception to one line and state the reason:

```ts
// eslint-disable-next-line unicorn/prefer-observer-apis -- Scroll percent is a document metric. IntersectionObserver watches elements.
window.addEventListener("scroll", onScroll, PASSIVE_SCROLL_OPTIONS);
```

## Typed test payloads

Build test request and response payloads from concrete typed contracts at each call site. Serialize there and check each error. Use raw wire literals only in dedicated wire-contract tests.

```go
request := Request{Version: Version, Method: MethodSubmitEvent, Event: &event}
body, err := json.Marshal(request)
require.NoError(t, err)
```

## Environment values

Define environment variables only in the [frontend schema](../frontend/src/shared/config/env/environment.mod.server.ts) or [backend schema](../cli/internal/config/config.go). Reject missing or invalid values there.

Read raw environment values only in frontend app-bindings middleware or in backend `config.LoadHealth()` and `config.LoadDataDir()`. Pass validated values through `getAppBindings()`, parameters, or request bindings. Add no later checks, defaults, or fallbacks.

Tests may set environment values to test schemas. Vite build constants such as `import.meta.env.DEV` and `import.meta.env.SSR` are permitted.

```ts
const { environment } = getAppBindings();
const { SITE_URL: siteUrl } = environment;
```

Pass the validated port from `config.Health` to the server:

```go
server := newServer(cfg.Port, runtime.logger)
```

## Dependency injection

Read dependencies through request-scoped application bindings or pass them as parameters. Do not store dependencies in mutable module-level state.

Inside a request handler, read the client from the bindings:

```ts
const { httpClient } = getAppBindings();
```

In `runHTTPServer`, use the `logger` parameter:

```go
logger.InfoContext(ctx, "actalog listening", slog.String(logKeyAddr, server.Addr))
```

## Fixed data in functions

Keep fixed object and array data outside the function that uses it. Give the data a constant name at module scope. In Go, use a package-level `var` for a fixed slice or map. Treat it as read-only.

A static literal has content. It uses no parameter, prop, state, or other binding from an enclosing function or block. Module constants, imports, and fixed JSX can supply its values. This placement rule does not apply to empty arrays or objects.

Read the module constant directly in the function when all callers use the same value. Add a parameter or prop with the named module constant as its default only when a caller or a test supplies a different value. In Go, have the caller pass the package value in that case.

Keep data that depends on the call inside the function. If the function computes or changes the value, pass it in or build it for that call. Do not move a clock read or a mutable work buffer to module scope to move its enclosing literal.

This preference applies to data. It does not apply to dependencies such as the React Query client and the tRPC client. Follow an existing lint rule if it requires a different pattern.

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

Do not share one object if the receiver compares objects by identity or uses them as keys. Build a new object each time the function needs one, even if the object contains only fixed data. Keep only the fixed inputs at module scope.

```ts
const buildFallbackHead = (meta = LANDING_STATIC_META) => ({ meta });
```

`Gap.valid` passes the package value to `slices.Contains`:

```go
var gapRemedies = map[GapReason][]Remedy{
	GapCapacity: {RemedyRetry},
}

func (g Gap) valid() bool {
	return slices.Contains(gapRemedies[g.Reason], g.Remedy)
}
```

## Issue titles

Give the title of each environment gap issue and each lint rule defect issue the form `<kind> (<effect>): <item> <problem>`. Use the rule name as the item for a lint rule defect. The fixed start lets maintainers find these issues with one search and order them by effect.

For `Environment gap`, use `blocks` when the verification step cannot run. Use `limits` when the step runs but checks less than it must.

For `Lint rule defect`, use `false negative` when the rule accepts code that it must reject. Use `error` when the rule stops with an error. Use `false positive` when the rule rejects correct code. Use `message` when the message does not state the problem and the fix.

Use the first effect that applies in the order shown. Give the other effects in the issue body.

```text
Environment gap (blocks): browser cannot start
Lint rule defect (false negative): no-module-scope-time accepts Date.now() in a module initializer
```

## Pull request evidence

Use the attach option of the GitHub command line when you create or edit the pull request description. The attach option uploads media without a browser. GitHub hosts the attachments. On a private repository, only people with access can open the attachments. Your account needs push access to the repository. Follow the [task evidence rules](agent/verification.md#task-evidence) to remove secrets and personal data before upload.

Refer to each image by its local path in the pull request description. The GitHub command line replaces the local path with the attachment URL. Keep the description file in the same directory as the media. Run the attachment command from that directory. Use the same relative path for each media file in the description and in the attach option.

This command attaches two images and three videos to the description of pull request 123:

```shell
cd .handoffs/pr-evidence &&
  gh pr edit 123 \
    --body-file ./body.md \
    --attach ./before.png \
    --attach ./after.png \
    --attach ./after.mp4 \
    --attach ./menu-before.mp4 \
    --attach ./menu-after.mp4
```

For a page or interaction, give a screenshot, a video, or both. Select the medium that shows the change. A screenshot cannot show motion or timing.

Put each video reference alone in its own paragraph. GitHub shows a video player in the pull request. If the change alters motion or timing that exists before the change, give a video of each state. Label each video Before or After with its short commit.

For screenshots, use a table with Before and After columns if the scenario shows the state before the change. The table lets readers compare both states in one place. Put the short commit for each side in its column heading. The short commit identifies the code for that state. Put the image in each cell. Add a caption below each image. The caption tells readers what the image shows.

For a command or endpoint, label the outputs Before and After if the scenario shows the state before the change. Give the short commit with each label. Put each output in its own code block. Output does not fit in a table cell.

For a scenario with no state before the change, give evidence for the head commit only. Give the short commit of the head commit.

````markdown
### Happy paths

- View an empty list

  1. Open the list page with no items.
  2. Read the message below the list title.

  | Before (`1a2b3c4`)                                                       | After (`5d6e7f8`)                                                              |
  | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
  | ![Before screenshot](./before.png)<br>The area below the title is blank. | ![After screenshot](./after.png)<br>The page shows “No items” below the title. |

  ![](./after.mp4)

- Request an empty list

  1. With no items, send a GET request to `/items`.
  2. Read the response body.

  **Before (`1a2b3c4`)**

  ```json
  { "items": null }
  ```

  **After (`5d6e7f8`)**

  ```json
  { "items": [] }
  ```

- Open the menu

  1. Select the menu button.
  2. Wait for the menu to open.

  **Before (`1a2b3c4`)**

  ![](./menu-before.mp4)

  **After (`5d6e7f8`)**

  ![](./menu-after.mp4)

- Request the item count

  1. With no items, send a GET request to `/items/count`.
  2. Read the response body.

  **Head commit (`5d6e7f8`)**

  ```json
  { "count": 0 }
  ```
````
