# Shared conventions

## Explicit use cases

Write each use case explicitly. Keep duplication at application call sites. Delete application helpers that only remove duplication. In tests, call the code under test explicitly in each test.

Use an explicit generic constraint that names the accepted types or required operations. For example, `validate[T Health | dataDirectory]` limits validation to the two configuration types. Each loader calls the parser with its own type:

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

## Local end-to-end test tools

Use Docker where possible as the container tool for local end-to-end tests. For example, in `frontend`, `docker compose -f compose.e2e.yaml up --build --wait` builds and starts the `runtime` target of the production Dockerfile.

Recommendation: Use PostHog feature flags to hide unreleased features.

```ts
const isEnabled = posthog.isFeatureEnabled("session-timeline") === true;
```

## Environment values and dependencies

Define environment variables only in the [frontend schema](../frontend/src/shared/config/env/environment.mod.server.ts) or [backend schema](../cli/internal/config/config.go). Reject missing or invalid values there.

Read raw environment values only in frontend app-bindings middleware or in backend `config.LoadHealth()` and `config.LoadDataDir()`. Add no later checks, defaults, or fallbacks.

Tests may set environment values to test schemas. Vite build constants such as `import.meta.env.DEV` and `import.meta.env.SSR` are permitted.

Read validated values and dependencies through request-scoped application bindings or pass them as parameters. Do not store dependencies in mutable module-level state.

```ts
const { environment, httpClient } = getAppBindings();
const { SITE_URL: siteUrl } = environment;
```

Pass the validated port from `config.Health` to the server:

```go
server := newServer(cfg.Port, runtime.logger)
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

Use the attach option of the GitHub command line when you create or edit the pull request description. The attach option uploads media without a browser. GitHub hosts the attachments. On a private repository, only people with access can open the attachments. Your account needs push access to the repository. Follow the [task evidence rules](agent/verification.md#task-evidence). Use them to select the medium and remove secrets and personal data before upload.

In the pull request description, refer to each image and video attachment by its local path. The GitHub command line replaces the local path with the attachment URL. Keep the description file in the same directory as the attachments. Run the attachment command from that directory. Use the same relative path for each attachment in the description and in the attach option.

```shell
cd .handoffs/pr-evidence &&
  gh pr edit 123 \
    --body-file ./body.md \
    --attach ./before.png \
    --attach ./after.png \
    --attach ./terminal-before.mp4 \
    --attach ./terminal-after.mp4 \
    --attach ./build-time.png
```

Label each state with its short commit. If the scenario shows the state before the change, label the states Before and After.

For screenshots of a scenario that shows the state before the change, use a table with Before and After columns. The table lets readers compare both states in one place. Put each label in its column heading. Put each image in its cell. Add a caption below each image. The caption tells readers what the image shows.

Give each video its own label. Put each video reference alone in its own paragraph. This lets GitHub show a video player in the pull request.

```markdown
| Before (`1a2b3c4`)                                                       | After (`5d6e7f8`)                                                              |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| ![Before screenshot](./before.png)<br>The area below the title is blank. | ![After screenshot](./after.png)<br>The page shows “No items” below the title. |
```

For an HTTP endpoint, put the request and the response in separate code blocks. Do not put them in a table cell.

````markdown
**Head commit (`5d6e7f8`)**

```shell
curl -sS -i http://localhost:8080/api/health
```

```text
HTTP/1.1 200 OK
Access-Control-Allow-Headers: Content-Type
Access-Control-Allow-Methods: GET, POST, OPTIONS
Access-Control-Allow-Origin: *
Content-Type: application/json
Date: Fri, 11 Dec 2026 07:19:27 GMT
Content-Length: 23

{"status":"reachable"}
```
````

Use VHS to record the terminal. Save this example as `terminal.tape` in `.handoffs/pr-evidence`. It records the CLI usage response when the user runs the binary without arguments.

```text
Output terminal.mp4
Set Width 1200
Set Height 500
Type "./actalog"
Enter
Wait+Screen /INVALID_INPUT/
Sleep 2s
```

Use separate checkouts for the merge base and the head commit. Run these commands from the head checkout. Set `base_checkout` to the path of the merge-base checkout. Build each revision to the same binary path. Run the same tape with `-o` to set each video path.

```shell
base_checkout=/absolute/path/to/merge-base
evidence="$PWD/.handoffs/pr-evidence"

go -C "$base_checkout/cli" build -o "$evidence/actalog" . &&
  (cd "$evidence" && vhs terminal.tape -o terminal-before.mp4)
go -C cli build -o "$evidence/actalog" . &&
  (cd "$evidence" && vhs terminal.tape -o terminal-after.mp4)
```

Put any raw terminal text below the video pair. Use one code block per state. This example shows commit `093eebf`, which adds `[<id>]` to the usage message.

````markdown
**Before (`ee5e396`)**

![](./terminal-before.mp4)

**After (`093eebf`)**

![](./terminal-after.mp4)

<details>
<summary>Raw terminal output</summary>

**Before (`ee5e396`)**

```text
{"schema_version":1,"ok":false,"operation":"usage","operation_id":"3f0c2553-ae29-4c2a-8d45-052d0a785a78","snapshot_id":null,"effect":"none","error":{"code":"INVALID_INPUT","message":"usage: actalog serve, actalog snapshot [--repo PATH], actalog rollback [--repo PATH] <id>, or actalog pg <snapshot|rollback> --url URL"},"conflicts":[],"log":"not_attempted","next":{"action":"correct_input","message":"usage: actalog serve, actalog snapshot [--repo PATH], actalog rollback [--repo PATH] <id>, or actalog pg <snapshot|rollback> --url URL"}}
```

**After (`093eebf`)**

```text
{"schema_version":1,"ok":false,"operation":"usage","operation_id":"3792a2fc-4382-48c5-9cd3-a299b22e5d4e","snapshot_id":null,"effect":"none","error":{"code":"INVALID_INPUT","message":"usage: actalog serve, actalog snapshot [--repo PATH], actalog rollback [--repo PATH] <id>, or actalog pg <snapshot|rollback> --url URL [<id>]"},"conflicts":[],"log":"not_attempted","next":{"action":"correct_input","message":"usage: actalog serve, actalog snapshot [--repo PATH], actalog rollback [--repo PATH] <id>, or actalog pg <snapshot|rollback> --url URL [<id>]"}}
```

</details>
````

For a chart, save this example as `chart.py` in `.handoffs/pr-evidence`. Replace the example commits and measurements with the values that you recorded. The bars show medians. The error bars show the minimum and maximum.

```python
from pathlib import Path
from statistics import median

import matplotlib.pyplot as plt

states = ["Before (1a2b3c4)", "After (5d6e7f8)"]
runs = [[520, 540, 530, 550, 510], [410, 400, 420, 440, 415]]
medians = [median(values) for values in runs]
lower = [median(values) - min(values) for values in runs]
upper = [max(values) - median(values) for values in runs]

fig, ax = plt.subplots()
ax.bar(states, medians, yerr=[lower, upper], capsize=5)
ax.set_xlabel("State (short commit)")
ax.set_ylabel("Build time (ms)")
ax.set_title("Median build time and min–max range")
fig.savefig(Path(__file__).with_name("build-time.png"), bbox_inches="tight")
```

```shell
chart_dir=.handoffs/pr-evidence
uv run --with matplotlib "$chart_dir/chart.py"
```

```markdown
![Median build time and min–max range](./build-time.png)

<details>
<summary>Raw build times</summary>

| Run | Before (`1a2b3c4`), ms | After (`5d6e7f8`), ms |
| --- | ---------------------- | --------------------- |
| 1   | 520                    | 410                   |
| 2   | 540                    | 400                   |
| 3   | 530                    | 420                   |
| 4   | 550                    | 440                   |
| 5   | 510                    | 415                   |

</details>
```
