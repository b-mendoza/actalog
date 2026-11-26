# Actalog

The broader product goal is to validate AI agent actions before they run, with a signed log of what happened. Mistakes can cause permanent loss.

## Language

**Actalog**:
The public name of the product. "Bedrock" was the codename.
_Avoid_: Bedrock

**Signed log**:
The append-only, hash-chained log of what happened in one agent session. Each entry is signed.
_Avoid_: signed record

**Signed log specification**:
The specification that lets a harness write the **Signed log** and a verifier check it.
_Avoid_: signed records specification

**Identity and permissions layer**:
The planned part of **Actalog** that records agent identity and what a task permits.
_Avoid_: identity and access layer

**Extension**:
A separate versioned package that adds a feature to **Actalog** without a change to the host.
_Avoid_: plugin
