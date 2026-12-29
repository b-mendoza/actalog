# Actalog

This glossary defines the terms for Actalog product text and design, including the [product decisions](docs/product-decisions.md#purpose-and-problem).

## Language

**Actalog**:
The public name of the product. "Bedrock" was the codename.
_Avoid_: Bedrock

**Signed log**:
The append-only, hash-chained log of what happened in one agent session. Each entry is signed.
_Avoid_: signed record

**Signed log specification**:
The public specification that lets a harness write the **Signed log** and others check it.
_Avoid_: signed records specification

**Identity and permissions layer**:
The planned part of **Actalog** that records agent identity and what a task permits.
_Avoid_: identity and access layer

**Extension**:
A separate versioned package that adds a feature to **Actalog** without a change to the host.
_Avoid_: plugin
