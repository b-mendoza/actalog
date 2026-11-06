#!/usr/bin/env bash
set -euo pipefail

service_dir="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
demo_dir="$(mktemp -d)"
container=""
export ACTALOG_DATA_DIR="$demo_dir/data"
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
    if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then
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
docker exec -i "$container" psql -X -U postgres -d actalog_demo_fixture -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
-- Synthetic demo data. This schema contains no customer data.
CREATE TYPE case_status AS ENUM ('open', 'closed');
CREATE TABLE cases (
    id integer PRIMARY KEY,
    title text NOT NULL,
    status case_status NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT '2026-01-01T00:00:00Z'
);
CREATE TABLE notes (
    id integer PRIMARY KEY,
    case_id integer NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    body text NOT NULL
);
CREATE FUNCTION touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at = clock_timestamp();
    RETURN NEW;
END;
$$;
CREATE TRIGGER cases_updated_at BEFORE UPDATE ON cases
FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
INSERT INTO cases (id, title, status)
SELECT n, 'Synthetic case ' || n,
    CASE WHEN n % 3 = 0 THEN 'closed'::case_status ELSE 'open'::case_status END
FROM generate_series(1, 200) AS n;
INSERT INTO notes (id, case_id, body)
SELECT n, ((n - 1) % 200) + 1, 'Synthetic note ' || n
FROM generate_series(1, 1000) AS n;
SQL

checksum_sql="SELECT 'cases', count(*), md5(string_agg(row_to_json(c)::text, E'\\n' ORDER BY id)) FROM cases c
UNION ALL SELECT 'notes', count(*), md5(string_agg(row_to_json(n)::text, E'\\n' ORDER BY id)) FROM notes n;"

echo '=== Seeded: table | row count | content checksum ==='
docker exec "$container" psql -X -U postgres -d actalog_demo_fixture -At -v ON_ERROR_STOP=1 -c "$checksum_sql" > "$demo_dir/before"
cat "$demo_dir/before"

echo '=== Save the database ==='
snapshot_json="$("$demo_dir/actalog" pg snapshot --url "$url")"
printf '%s\n' "$snapshot_json"
snapshot_id="$(printf '%s\n' "$snapshot_json" | sed -n 's/.*"snapshot_id":"\([a-f0-9-]*\)".*/\1/p')"
test -n "$snapshot_id"

echo '=== Break the database ==='
docker exec "$container" psql -X -U postgres -d actalog_demo_fixture -v ON_ERROR_STOP=1 -c 'DROP TABLE notes; DELETE FROM cases WHERE id % 2 = 0;'
docker exec "$container" psql -X -U postgres -d actalog_demo_fixture -At -v ON_ERROR_STOP=1 -c "SELECT 'cases', count(*) FROM cases; SELECT 'notes', coalesce(to_regclass('notes')::text, 'missing');"

echo '=== Roll back the database ==='
"$demo_dir/actalog" pg rollback --url "$url" "$snapshot_id"
docker exec "$container" psql -X -U postgres -d actalog_demo_fixture -At -v ON_ERROR_STOP=1 -c "$checksum_sql" > "$demo_dir/after"
cat "$demo_dir/after"
diff -u "$demo_dir/before" "$demo_dir/after"

echo '=== Verify trigger, foreign key, and repeat rollback ==='
# Exercise the restored trigger and cascading foreign key.
docker exec "$container" psql -X -U postgres -d actalog_demo_fixture -At -v ON_ERROR_STOP=1 -c "DO \$\$ BEGIN
UPDATE cases SET title = 'Changed' WHERE id = 1;
IF (SELECT updated_at FROM cases WHERE id = 1) = '2026-01-01T00:00:00Z'::timestamptz THEN RAISE EXCEPTION 'trigger did not run'; END IF;
DELETE FROM cases WHERE id = 1;
IF EXISTS (SELECT FROM notes WHERE case_id = 1) THEN RAISE EXCEPTION 'cascade did not run'; END IF;
END \$\$;"
"$demo_dir/actalog" pg rollback --url "$url" "$snapshot_id"
docker exec "$container" psql -X -U postgres -d actalog_demo_fixture -At -v ON_ERROR_STOP=1 -c "$checksum_sql" > "$demo_dir/repeated"
diff -u "$demo_dir/before" "$demo_dir/repeated"
echo 'PASS: row counts, content checksums, trigger, foreign key, and repeat rollback match.'

echo '=== Refuse a target with a finite connection limit ==='
docker exec "$container" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 -c 'ALTER DATABASE actalog_demo_fixture CONNECTION LIMIT 5;'
snapshot_names_sql="SELECT datname FROM pg_database WHERE starts_with(datname, 'actalog_snap_') ORDER BY datname;"
docker exec "$container" psql -X -U postgres -d postgres -At -v ON_ERROR_STOP=1 -c "$snapshot_names_sql" > "$demo_dir/snapshots-before-refusal"
if refusal_json="$("$demo_dir/actalog" pg snapshot --url "$url")"; then
    printf '%s\n' "$refusal_json"
    echo 'FAIL: snapshot accepted a target with a finite connection limit.' >&2
    exit 1
fi
printf '%s\n' "$refusal_json"
printf '%s\n' "$refusal_json" | grep -Fq '"ok":false'
printf '%s\n' "$refusal_json" | grep -Fq '"effect":"none"'
printf '%s\n' "$refusal_json" | grep -Fq '"snapshot_id":null'
printf '%s\n' "$refusal_json" | grep -Fq '"code":"UNSUPPORTED_TARGET","message":"target database has settings this demo cannot restore"'
docker exec "$container" psql -X -U postgres -d postgres -At -v ON_ERROR_STOP=1 -c "$snapshot_names_sql" > "$demo_dir/snapshots-after-refusal"
diff -u "$demo_dir/snapshots-before-refusal" "$demo_dir/snapshots-after-refusal"
echo 'PASS: finite connection limit refused without creating a snapshot database.'
