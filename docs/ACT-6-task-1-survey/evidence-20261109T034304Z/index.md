# ACT-6 Task 1 evidence index

Run root: `/tmp/actalog-ACT-6-task-1/20261109T034304Z/`.
Host: local macOS 27.2, Darwin 27.2.0, arm64. Collection date: 2026-11-09 UTC.
Status: STOPPED_FOR_USER_INPUT. Native acceptance is incomplete.

## Scope and approvals

The user approved public-source reading, isolated disposable probes, the planned branch, ACT-62 startup, and a Category A draft survey. The user did not approve a real Bot action, webhook call, account change, real harness configuration change, or credential copy. None ran. No product service, telemetry, TCP/UDP listener, OS service, commit, push or PR ran.

Grok Bot documentation came first. Grok native probes paused for approval. Claude Code documentation followed. No native deep probe ran for either product. The other 11 products received desk research only.

## Files

- `matrix.md` and `matrix.json`: 13 ordered product rows. Native observations are all not observed.
- `sources.jsonl`: 36 source records. These comprise 34 retrieved official pages, one blocked reference, and one partial Context7 record. Do not treat the blocked reference or partial retrieval as a verified current CLI schema.
- `cases.jsonl`: 24 blocked native cases and three local-simulation groups. No blocked case is a pass.
- `assembly-validation.json`: positive structural checks of the combined evidence. This is not a requirements gate or a semantic proof.
- `desk-findings.json`, `desk-sources.jsonl`, `desk-validation.json`, `desk-fetch-gaps.json`: the other 11 rows and their retrieval limits.
- `first-release-findings.json`, `first-release-sources.jsonl`, `first-release-validation.json`: Grok Bot and partial Claude Code findings.
- `rows/`: product-specific fields, source snapshots, findings, and the partial Claude hook event table.
- `local-probe-environment.json`, `local-probe-procedure.txt`, `local-probe-summary.json`: runtime inventory, procedure and local results.
- `relay/macos/`: local fixture observations, inert source snapshots, raw timing samples, integrity hashes and cleanup evidence. Use the final top-level result, not earlier run-1/run-2 results.
- `relay/linux/status.json`: unavailable Linux environment.
- `approval-proposal.txt`: exact proposed commands, skill text, routine text, payload, counts, cleanup and remaining user choices. It grants no approval.

## Main results

The final disposable suite passed 12 checks. Both Unix-socket peers reported UID 501. Socket mode was 0600 and runtime directories were 0700. Sixteen concurrent clients caused one relay start. The bounded spool accepted eight records and reported eight losses. Crash recovery, slow sink, actual record-write failure, idle stop, privacy sentinels, and synthetic binding/off-state checks passed locally.

With 20 warmups and 200 measured samples, process-start-to-socket-reply-and-exit p50/p95 was 125.523125/161.391084 ms. Persistent warm-socket p50/p95 was 1.032625/1.828167 ms. Both used a 95-byte wire payload. These are different timing boundaries on a loaded Python fixture. Neither is a native hook measurement or a durable-fsync guarantee. No HTTPS benchmark ran.

The direct Claude Code hook reference returned HTTP 403. The required T3 codex delegation route returned parent_not_active. No retry or scraper bypass ran. The full current hook schema, compact behavior and native key delivery remain open.

## Cleanup and retention

The probe worker recorded 305 removed run-owned paths and no remaining relay. Scratch/runtime roots were empty after cleanup. Source snapshots are inert evidence, not an installed service. The worker reported 236 verified integrity entries. No real settings needed restoration. The coordinator applied mode 0700 to evidence directories and 0600 to evidence files after collection, including files created with more permissive defaults. The run root was private throughout.

This evidence is temporary. OS cleanup may delete it. No durable evidence directory or off-machine evidence transfer is approved. The repository draft records the conclusions, not the raw evidence. Required follow-up work and release blockers remain open.
