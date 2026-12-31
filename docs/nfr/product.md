# Product requirements

## Release constraints

| Context                     | Stimulus                                                        | Acceptance                                                                                                                           |
| --------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Planned ACT-6 distribution  | Publish and install a release                                   | Sign releases, publish checksums and pin the install hash. These safeguards are not yet delivered.                                   |
| First release               | Distribute the CLI                                              | Support macOS and Linux. Windows is outside scope.                                                                                   |
| Agent events and audit logs | Store or read an event or audit entry                           | Store agent events and audit logs remotely. The CLI, hosted MCP server and GUI must read the same data from one authoritative store. |
| Hosted records              | An event reaches only the outbox                                | Apply the [record definition](../product-decisions.md#first-release). Do not count a queued event as a record.                       |
| Planned validation          | A check fails                                                   | Apply the [failure rules](../product-decisions.md#validation-and-ownership).                                                         |
| Planned validation          | A required snapshot fails or doubt remains after the last check | Apply the [last resort rule](../product-decisions.md#last-resort).                                                                   |
| Planned recovery            | Snapshot a large target                                         | Storage cost should follow the amount of change, not total size.                                                                     |
| Planned verification        | Rebuild with the same source, environment and instructions      | Produce bit-for-bit identical artifacts. See [audit evidence](../design.md#audit-evidence).                                          |
| Planned extensions          | Load a package or change the host API                           | Apply [package integrity](../extensions.md#package-integrity) and [compatibility](../extensions.md#versioning-and-compatibility).    |
