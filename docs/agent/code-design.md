# Code design

Use these general design practices in every service and language. For facts, the code is the source of truth.

## Construction over validation

- Construct a structured value when one part of it can vary. Accept the variable part as input. Keep the fixed parts in code. Check whether construction can remove a state before you add validation for it. When construction removes an invalid state, delete its validator and rejection tests.
- Validate external input before use. Match each check to the input's meaning and risk. A format check does not prove that a resource exists or that access is permitted. Validate an input-selected destination before you send trusted data to it.

## Decisions

- Make each decision in one place. Keep an independent guard at each trust boundary, even when another layer enforces the same decision. A trust boundary can be a network edge, a process boundary, or a write to storage. One guard must still protect its boundary if another guard fails.
- Before you remove a duplicate decision, find its source. A generated file copies its source. It is not a second decision site. Keep the setting in the source. To change the generated file, change the source and generate the file again.

## Names

- Give a collection a name that matches its type. Do not call a map a list.

## Comments

- Use a comment to explain a reason that the code cannot express. The reason can be a constraint, a trade-off, or a non-obvious invariant. Do not use a comment to narrate code behavior or change history. Put change notes such as "removed X" and "now uses Y instead" in the commit message.
