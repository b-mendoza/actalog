# Use a random UUID as the snapshot ID

Status: Current

Use random UUID v4 snapshot IDs for Git and the Postgres demo. For Git, name the ref `refs/actalog/snapshots/<uuid>` and the bundle `<uuid>.bundle`. The bundle pins the stash commit SHA.

Reason: separate snapshot identity from Git content identity.
