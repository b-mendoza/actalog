-- name: CreateEvents :exec
CREATE TABLE events (
  id INTEGER PRIMARY KEY,
  body BLOB NOT NULL
);

-- name: InsertEvent :exec
INSERT INTO events (body) VALUES (?);

-- name: CountEvents :one
SELECT count(*) FROM events;

-- name: ListEventBodies :many
SELECT body FROM events ORDER BY id;
