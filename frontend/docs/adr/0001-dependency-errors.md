# Map only dependency failures

## Status

Accepted, implemented.

## Context

A programming defect must not be diagnosed as a failed dependency. A visitor needs a safe failure response, while an operator needs the evidence to locate the failing operation.

## Decision

Represent expected dependency and decoder failures in the Effect error channel. Map only the call or decoder that can fail. The request executor inspects the Exit and records typed failures, cancellation and defects separately. The procedure or server function translates expected failures into its public contract. A defect never passes through a dependency failure mapper.

## Consequences

Return fixed client-safe messages and an opaque request reference. Application diagnostics keep causes in memory. Emit only the approved classifications, source locations and next actions in the [server diagnostics](../architecture.md#server-diagnostics). Never expose an upstream response body, endpoint, raw schema issue, exception text or stack to a visitor.
