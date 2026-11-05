#!/usr/bin/env bash
set -euo pipefail

service_dir="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
demo_dir="$(mktemp -d)"
container=""
cleanup() {
    if test -n "$container"; then
        docker rm -f "$container" >/dev/null
    fi
    rm -rf -- "$demo_dir"
}
trap cleanup EXIT

echo '=== Build the local Postgres recovery CLI ==='
go -C "$service_dir" build -o "$demo_dir/actalog" .

echo '=== Start a temporary Postgres server ==='
container="$(docker run -d --rm -e POSTGRES_HOST_AUTH_METHOD=trust -p 127.0.0.1::5432 postgres:16)"
ready=false
for attempt in $(seq 1 60); do
    if docker exec "$container" pg_isready -U postgres >/dev/null 2>&1; then
        ready=true
        break
    fi
    sleep 1
done
if test "$ready" != true; then
    docker logs "$container"
    exit 1
fi
port="$(docker port "$container" 5432/tcp | sed 's/.*://')"
url="postgres://postgres@127.0.0.1:$port/actalog_demo_fixture?sslmode=disable"
docker exec "$container" createdb -U postgres actalog_demo_fixture
docker exec -i "$container" psql -X -U postgres -d actalog_demo_fixture -v ON_ERROR_STOP=1 < "$service_dir/scripts/demo-postgres-seed.sql" >/dev/null

checksum_sql="SELECT 'cases', count(*), md5(string_agg(row_to_json(c)::text, E'\\n' ORDER BY id)) FROM cases c
UNION ALL SELECT 'notes', count(*), md5(string_agg(row_to_json(n)::text, E'\\n' ORDER BY id)) FROM notes n
UNION ALL SELECT 'audit_events', count(*), md5(string_agg(row_to_json(a)::text, E'\\n' ORDER BY id)) FROM audit_events a;"

echo '=== Seeded: table | row count | content checksum ==='
docker exec "$container" psql -X -U postgres -d actalog_demo_fixture -At -v ON_ERROR_STOP=1 -c "$checksum_sql" > "$demo_dir/before"
cat "$demo_dir/before"

echo '=== Save the database ==='
snapshot_json="$("$demo_dir/actalog" pg snapshot --url "$url" --store "$demo_dir/store")"
printf '%s\n' "$snapshot_json"
snapshot_id="$(printf '%s\n' "$snapshot_json" | sed -n 's/.*"snapshot_id":"\([a-f0-9-]*\)".*/\1/p')"
test -n "$snapshot_id"

echo '=== Break the database ==='
docker exec "$container" psql -X -U postgres -d actalog_demo_fixture -v ON_ERROR_STOP=1 -c 'DROP TABLE notes; DELETE FROM cases WHERE id % 2 = 0;'
docker exec "$container" psql -X -U postgres -d actalog_demo_fixture -At -v ON_ERROR_STOP=1 -c "SELECT 'cases', count(*) FROM cases; SELECT 'notes', coalesce(to_regclass('notes')::text, 'missing'); SELECT 'audit_events', count(*) FROM audit_events;"

echo '=== Roll back the database ==='
"$demo_dir/actalog" pg rollback --url "$url" --store "$demo_dir/store" "$snapshot_id"
docker exec "$container" psql -X -U postgres -d actalog_demo_fixture -At -v ON_ERROR_STOP=1 -c "$checksum_sql" > "$demo_dir/after"
cat "$demo_dir/after"
diff -u "$demo_dir/before" "$demo_dir/after"

echo '=== Verify trigger, foreign key, and repeat rollback ==='
# Exercise the restored trigger and cascading foreign key, not only their catalog entries.
docker exec "$container" psql -X -U postgres -d actalog_demo_fixture -At -v ON_ERROR_STOP=1 -c "DO \$\$ BEGIN
IF NOT EXISTS (SELECT FROM pg_trigger WHERE tgname = 'cases_updated_at' AND NOT tgisinternal) THEN RAISE EXCEPTION 'trigger missing'; END IF;
IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = 'notes'::regclass AND contype = 'f') THEN RAISE EXCEPTION 'foreign key missing'; END IF;
UPDATE cases SET title = 'Changed' WHERE id = 1;
IF (SELECT updated_at FROM cases WHERE id = 1) = '2026-01-01T00:00:00Z'::timestamptz THEN RAISE EXCEPTION 'trigger did not run'; END IF;
DELETE FROM cases WHERE id = 1;
IF EXISTS (SELECT FROM notes WHERE case_id = 1) THEN RAISE EXCEPTION 'cascade did not run'; END IF;
END \$\$;"
"$demo_dir/actalog" pg rollback --url "$url" --store "$demo_dir/store" "$snapshot_id"
docker exec "$container" psql -X -U postgres -d actalog_demo_fixture -At -v ON_ERROR_STOP=1 -c "$checksum_sql" > "$demo_dir/repeated"
diff -u "$demo_dir/before" "$demo_dir/repeated"
echo 'PASS: row counts, content checksums, trigger, foreign key, and repeat rollback match.'
