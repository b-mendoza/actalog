# Code design

## Construction over validation

- Construct a structured value when one part of it can vary. Accept the variable part as input. Keep the fixed parts in code. Check whether construction can remove a state before you add validation for it. When construction removes an invalid state, delete its validator and rejection tests.
- Declare boundary inputs and validate them before domain logic. Return explicit errors for unknown or invalid values rather than silently coercing, defaulting or dropping them. Validate an input-selected destination before sending trusted data. Match the check to the input’s meaning and risk. Syntax alone does not establish existence or permission.

## Decisions

- Keep one source for each decision, but guard each trust boundary independently, including network, process and storage boundaries. One guard must still work if another fails.
- Change the source of generated settings. A generated copy is not a second decision site.

## Third-party integrations

- Put each integration with a third-party library, API, or service behind the smallest Actalog-owned interface that meets these rules.
- Use inbound and outbound normalization layers at the interface. Keep third-party formats out of system code so you can replace the implementation without changing that code.
- Give this separation lower priority for the database engine.
- When a third-party specification is not stable, key inbound normalization by the specification version that each source reports.
- Keep each breaking change in the specification inside the normalization layer.

## Names and comments

- Give a collection a name that matches its type. Do not call a map a list.
- Use a comment to explain a reason that the code cannot express. The reason can be a constraint, a trade-off, or a non-obvious invariant. Do not use a comment to narrate code behavior or change history. Put change notes such as "removed X" and "now uses Y instead" in the commit message.
