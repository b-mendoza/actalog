# Code design

## Construction over validation

- Construct a structured value when one part of it can vary. Accept the variable part as input. Keep the fixed parts in code. Check whether construction can remove a state before you add validation for it. When construction removes an invalid state, delete its validator and rejection tests.
- Validate external input before use. Match each check to the input's meaning and risk. A format check does not prove that a resource exists or that access is permitted. Validate an input-selected destination before you send trusted data to it.

## Decisions

- Make each decision in one place. Keep an independent guard at each trust boundary, even when another layer enforces the same decision. A trust boundary can be a network edge, a process boundary, or a write to storage. One guard must still protect its boundary if another guard fails.
- Before you remove a duplicate decision, find its source. A generated file copies its source. It is not a second decision site. Keep the setting in the source.

## Third-party integrations

- Put each integration with a third-party library, API, or service behind an Actalog-owned interface.
- Use the smallest Actalog-owned interface that meets these rules. Do not add a layer only to prepare for a possible replacement.
- Use inbound and outbound normalization layers at the interface. Keep third-party formats out of system code so you can replace the implementation without changing that code.
- Give this separation lower priority for the database engine. The engine is unlikely to change.
- When a third-party specification is not stable, key inbound normalization by the specification version that each source reports. This works like the relay's versioned event schema, applied to inbound third-party data. Different sources can report different versions at the same time. A mapping to only the latest version mislabels data from older sources without an error.
- Keep each breaking change in the specification inside the normalization layer. Code that uses the third-party SDK must not change.
- Apply these rules to the OpenTelemetry GenAI integration. The [OpenTelemetry GenAI semantic conventions](https://github.com/open-telemetry/semantic-conventions-genai) are not stable. Put Actalog's OpenTelemetry integration behind an Actalog-owned abstraction layer. The [OpenTelemetry GenAI mapping](../../cli/docs/capture-contract.md#opentelemetry-genai-mapping) gives the current field mapping and its stability limits.

## Names and comments

- Give a collection a name that matches its type. Do not call a map a list.
- Use a comment to explain a reason that the code cannot express. The reason can be a constraint, a trade-off, or a non-obvious invariant. Do not use a comment to narrate code behavior or change history. Put change notes such as "removed X" and "now uses Y instead" in the commit message.
