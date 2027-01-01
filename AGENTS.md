# Agent guide for Actalog

Actalog is building validation and recovery for agent actions. The [current system](docs/architecture.md) is not the [planned design](docs/design.md).

- For product scope, claims or vocabulary, read [product decisions](docs/product-decisions.md) and the [glossary](GLOSSARY.md). For extension work, read the [planned interface](docs/extensions.md).
- Before changing a decision, read the applicable [requirements](docs/nfr/product.md) and [decisions](docs/adr/) and their service counterparts.
- Before code edits or dependency choices, read [shared conventions](docs/agent/conventions.md) and [testing](docs/agent/testing.md). Before any service edit, read the [CLI](cli/AGENTS.md) or [frontend](frontend/AGENTS.md) guide, including the Solid reactivity diagnostics procedure for frontend work. Use code for current facts. Project guides take precedence over skills.
- For task scope, blockers, branch updates, cleanup, documentation or review, read [workflow](docs/agent/workflow.md).
- After substantive changes and before checks, commits, pull requests or completion, read [verification](docs/agent/verification.md). Reject delegated results without the required [evidence](docs/agent/verification.md#task-evidence).
- Commit, push or open pull requests only on request. Stage only task paths. Create issues only on request, except for the [issues that verification requires](docs/agent/verification.md#verification-issues).
- Delegate broad searches, multi-file audits, self-contained investigations, parallel subtasks and work that requires delegation. Ask before dispatch when unsure.
- Claude Code sessions follow [model topology](docs/agent/model-topology.md). `CLAUDE.md` loads it automatically.
