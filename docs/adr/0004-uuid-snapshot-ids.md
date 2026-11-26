# Use a random UUID as the snapshot ID

Use a random UUID v4 as the snapshot ID. Name the private ref `refs/actalog/snapshots/<uuid>` and the bundle `<uuid>.bundle`. The bundle pins the stash commit SHA as the integrity check. This separates snapshot identity from Git content identity.
