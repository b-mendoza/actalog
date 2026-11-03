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
CREATE TABLE audit_events (
    id integer PRIMARY KEY,
    event text NOT NULL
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
INSERT INTO audit_events (id, event)
SELECT n, 'Synthetic event ' || n FROM generate_series(1, 50) AS n;
