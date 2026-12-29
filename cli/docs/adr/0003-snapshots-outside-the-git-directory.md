# Keep durable snapshots outside the project's Git directory

Status: Current

Keep durable bundles under `ACTALOG_DATA_DIR`, outside the work tree and common Git directory.

Reason: bundles must survive project deletion. See [storage limits](../architecture.md#storage-and-transfer).
