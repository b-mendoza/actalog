# Pull request evidence

Use the attach option of the GitHub command line when you create or edit the pull request description. The attach option uploads media without a browser. GitHub hosts the attachments. On a private repository, only people with access can open the attachments. Your account needs push access to the repository. Follow the [task evidence rules](verification.md#task-evidence). Use them to select the medium and remove secrets and personal data before upload.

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
