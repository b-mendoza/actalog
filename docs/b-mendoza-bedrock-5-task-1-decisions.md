## Per-Task Decisions — Task 1: Define the git recovery contract and snapshot method

> TICKET_KEY: b-mendoza-bedrock-5 Mode: critique Iteration: 1

### Decisions

| # | Item ID | Category | Outcome | Answer | Rationale |
| --- | --- | --- | --- | --- | --- |
| 1 | DQ-1-a | task-question | resolved | The developer answered on 2026-11-03, before Phase 5. Use repository-root `bedrock.yaml`. The `snapshot.include_ignored` key holds a list of paths. This slice reads only that key and adds no other policy behavior. The later policy file extends the same file. A repeatable per-snapshot CLI flag replaces the list for one run under CQ1a. | Use one config file now and later. No migration is needed. |

### Questions Marked Irrelevant

| # | Question | Reason |
| --- | --- | --- |
| 1 | DQ-1-a deferral until Task 1 execution | The developer answered before Phase 5. The deferral no longer applies. Do not ask again. |

### Implementation Updates Required

- Write Task 1's planned contract and one-paragraph method decision in new `docs/git-recovery.md`. Start it with a `> **Design.**` banner, as in `docs/extensions.md` and `docs/receipts-audit.md`.
- Add one link to `docs/git-recovery.md` under `## Docs` in `archive/README.md`.
- Leave `cli/docs/architecture.md` and `docs/architecture.md` unchanged in Task 1. CLAUDE.md says factual references describe current code and do not define requirements. Tasks 2 through 8 update them as code lands.
- Update Task 1's affected-artifact field and method-location note in the main plan. The contract belongs in the design document, not a current architecture reference.
- Record the resolved `bedrock.yaml` boundary in Task 1 and remove the instruction to ask DQ-1-a again. Keep CQ1a's CLI replacement rule. Add no new deferred question.
