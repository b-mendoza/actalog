# Refactoring Recommendation - b-mendoza-bedrock-5 Task 1: Define the git recovery contract and snapshot method

## Verdict

No refactoring needed.

The brief, execution plan, and test specification identify the same Task 1. This task adds `docs/git-recovery.md` and one link in `archive/README.md`. It changes no runtime behavior. Neither planned change requires code cleanup.

The inspected code supports this boundary. `cli/main.go` loads service configuration before it starts telemetry and the HTTP server. `cli/internal/config/config.go` defines environment configuration, not repository configuration. `cli/internal/snapshot/` does not exist. Separating future recovery commands from HTTP startup is later implementation work, not a prerequisite for this design document.

`docs/extensions.md` and `docs/receipts-audit.md` already show the required design-banner pattern. `archive/README.md` already lists both documents under `## Docs`. The executor can follow that pattern and add the new link without changing the document structure.

References fetched: none. The documentation-only scope determines this verdict. No external refactoring definition or abstraction comparison would change it. The snapshot-method comparison remains Task 1 design work.

## Before Implementation

None.

Read the existing design documents and the approved planning artifacts. No code move, interface extraction, document reorganization, or test cleanup is needed before writing the contract.

## During Implementation

None.

Write the planned contract in `docs/git-recovery.md`. Use the exact title and design banner from the execution plan. Add only the specified link under `## Docs` in `archive/README.md`. These are task deliverables, not refactoring recommendations.

Keep `docs/architecture.md` and `cli/docs/architecture.md` unchanged. Both describe current code. The new design document must not present the planned snapshot package or commands as implemented behavior.

## Out of Scope

- Keep `cli/main.go` and `cli/internal/config/config.go` unchanged. Task 1 does not add command dispatch, a YAML loader, or recovery code. Refactoring startup now would change working code without helping this document-only task.
- Do not create `cli/internal/snapshot/`, a shared recovery engine, or a backend-selection interface. Compare the two snapshot methods in the contract and choose one. That comparison does not require implementation of either method.
- Leave existing Go tests and their setup unchanged. Their current HTTP and configuration checks do not need new recovery fixtures or shared helpers.
- Leave the existing design documents, product decisions, and archive text unchanged apart from the approved index link. A broader documentation cleanup would expand this task.
- Leave the repository-root `bedrock.yaml` file and its loader to later implementation tasks. Task 1 records only the agreed configuration contract.

## Impact on Existing Tests

No existing test needs a change. `cli/main_test.go` tests configuration rejection and HTTP behavior. Those tests cannot prove the planned snapshot method or recovery guarantees.

Use G1 through G6 in the test specification to review the new contract. Use short read-only checks for the title, exact banner, single index link, and link target. Review state preservation, ignored-path scope, rejection cases, and operation outcomes as contract requirements. Do not report these reviews as passed runtime tests.

After the substantive design edit, run `go -C cli tool task lint` from the repository root, as the execution plan requires. Before any separately authorized commit, run `go -C cli tool task test`. `cli/Taskfile.yml` defines these checks. They check existing code, not the correctness of an unimplemented recovery method. This refactoring review did not run them.

## Blockers / Ambiguities

None prevents this recommendation. All three input artifacts have matching identities. DQ-1-a resolves the configuration source.

The executor must still show that the selected snapshot method meets CQ1, CQ1a, and CQ2. Stop with the specific unmet requirement if neither candidate meets them. Do not use refactoring to hide a method gap or expand repository support. Runtime recovery verification remains later work, as the test specification states.
