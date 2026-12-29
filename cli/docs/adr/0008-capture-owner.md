# Keep capture ownership through replacement

## Status

Provisional, implemented.

## Context

A new database inode must not break singleton ownership. Logical deletion can leave content on free pages.

## Decision

Keep the original open file description through child launch with x/sys/unix.Flock and exec.Cmd.ExtraFiles. Close the parent's reference without LOCK_UN. Commit the rewrite marker with restricted state. Compact live keys into a private replacement before clearing the restriction on access.

## Consequences

Parent death does not release the child's claim. A failed rewrite blocks access until recovery. A successful rewrite is not secure erasure. See [privacy limits](../capture-contract.md#privacy-and-disk-pages).
