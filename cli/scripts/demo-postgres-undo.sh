#!/usr/bin/env bash
set -euo pipefail

service_dir="$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)"
demo_dir="$(mktemp -d)"
container=""
export ACTALOG_DATA_DIR="$demo_dir/data"
cleanup() {
    if test -n "$container"; then
        docker rm -f -v "$container" >/dev/null
    fi
    rm -rf -- "$demo_dir"
}
trap cleanup EXIT

go -C "$service_dir" build -o "$demo_dir/actalog" .

echo '=== Start a temporary Postgres server ==='
container="$(docker run -d --rm -e POSTGRES_HOST_AUTH_METHOD=trust -p 127.0.0.1::5432 postgres:16)"
for attempt in {1..60}; do
    if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then
        break
    fi
    if (( attempt == 60 )); then
        docker logs "$container"
        exit 1
    fi
    sleep 1
done
port="$(docker port "$container" 5432/tcp | sed 's/.*://')"
url="postgres://postgres@127.0.0.1:$port/actalog_demo_fixture?sslmode=disable"
docker exec "$container" createdb -U postgres actalog_demo_fixture
psql=(docker exec "$container" psql -X -U postgres -At -v ON_ERROR_STOP=1)
fixture=("${psql[@]}" -d actalog_demo_fixture)
"${fixture[@]}" -c "CREATE TABLE notes (id integer PRIMARY KEY, body text NOT NULL);
INSERT INTO notes VALUES (1, 'Call supplier'), (2, 'Check delivery');"
rows='SELECT id, body FROM notes ORDER BY id;'
"${fixture[@]}" -c "$rows" | tee "$demo_dir/before"

echo '=== Save the database ==='
"$demo_dir/actalog" pg snapshot --url "$url" | tee "$demo_dir/snapshot.json"
snapshot_id="$(sed -n 's/.*"snapshot_id":"\([a-f0-9-]*\)".*/\1/p' "$demo_dir/snapshot.json")"
test -n "$snapshot_id"

for attempt in 1 2; do
    echo "=== Drop notes and restore the same snapshot (attempt $attempt) ==="
    "${fixture[@]}" -c 'DROP TABLE notes;'
    "$demo_dir/actalog" pg rollback --url "$url" "$snapshot_id"
    "${fixture[@]}" -c "$rows" | tee "$demo_dir/after"
    diff -u "$demo_dir/before" "$demo_dir/after"
done
echo 'PASS: Rollback restored the dropped table twice from one snapshot.'

echo '=== Refuse a target with a finite connection limit ==='
"${psql[@]}" -d postgres -c 'ALTER DATABASE actalog_demo_fixture CONNECTION LIMIT 5;'
snapshot_names_sql="SELECT datname FROM pg_database WHERE starts_with(datname, 'actalog_snap_') ORDER BY datname;"
"${psql[@]}" -d postgres -c "$snapshot_names_sql" > "$demo_dir/snapshots-before-refusal"
if refusal_json="$("$demo_dir/actalog" pg snapshot --url "$url")"; then
    printf '%s\n' "$refusal_json"
    echo 'FAIL: snapshot accepted a target with a finite connection limit.' >&2
    exit 1
fi
printf '%s\n' "$refusal_json"
grep -Fq '"code":"UNSUPPORTED_TARGET"' <<<"$refusal_json"
"${psql[@]}" -d postgres -c "$snapshot_names_sql" > "$demo_dir/snapshots-after-refusal"
diff -u "$demo_dir/snapshots-before-refusal" "$demo_dir/snapshots-after-refusal"
echo 'PASS: Postgres recovery refused the target. The snapshot list did not change.'
