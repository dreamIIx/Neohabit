\set ON_ERROR_STOP on

-- One-time legacy-entry date backfill.
--
-- 1. Back up your database first.
-- 2. Replace the example username and default timezone below.
-- 3. Add one row for each period spent in another timezone. Ranges are matched
--    against created_at (when the entry was recorded), not the entry's own date.
-- 4. Run with: psql "$PG_DSN" -f scripts/repair_entry_dates.sql
--
-- The original date/date_start timestamps and values are never changed.
-- The script prints a preview before applying the updates. Run it before adding
-- new entries with the fixed application; it is intended for legacy data only.

BEGIN;
SET LOCAL TIME ZONE 'UTC';

CREATE TEMP TABLE repair_user_defaults (
    username TEXT PRIMARY KEY,
    default_timezone TEXT NOT NULL
) ON COMMIT DROP;

CREATE TEMP TABLE repair_timezone_ranges (
    username TEXT NOT NULL,
    valid_from TIMESTAMPTZ NOT NULL,
    valid_to TIMESTAMPTZ,
    timezone TEXT NOT NULL
) ON COMMIT DROP;

-- >>> EDIT THIS SECTION <<<
INSERT INTO repair_user_defaults (username, default_timezone)
VALUES ('your_username', 'UTC');

-- Examples (replace or remove):
-- INSERT INTO repair_timezone_ranges (username, valid_from, valid_to, timezone)
-- VALUES
--     ('your_username', TIMESTAMPTZ '2026-02-01 14:00:00Z',
--      TIMESTAMPTZ '2026-02-10 09:00:00Z', 'America/New_York'),
--     ('your_username', TIMESTAMPTZ '2026-02-10 09:00:00Z',
--      TIMESTAMPTZ '2026-02-20 18:00:00Z', 'Asia/Tokyo');
-- >>> END EDIT <<<

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM repair_user_defaults d
        LEFT JOIN pg_timezone_names z ON z.name = d.default_timezone
        WHERE z.name IS NULL
    ) THEN
        RAISE EXCEPTION 'An invalid default IANA timezone was configured';
    END IF;

    IF EXISTS (
        SELECT 1 FROM repair_timezone_ranges r
        LEFT JOIN pg_timezone_names z ON z.name = r.timezone
        WHERE z.name IS NULL
    ) THEN
        RAISE EXCEPTION 'An invalid range IANA timezone was configured';
    END IF;

    IF EXISTS (
        SELECT 1 FROM repair_timezone_ranges
        WHERE valid_to IS NOT NULL AND valid_to <= valid_from
    ) THEN
        RAISE EXCEPTION 'Every range valid_to must be later than valid_from';
    END IF;
END
$$;

CREATE TEMP TABLE repair_habit_data ON COMMIT DROP AS
SELECT
    hd.id,
    COALESCE((
        SELECT r.timezone
        FROM repair_timezone_ranges r
        WHERE r.username = u.username
          AND hd.created_at >= r.valid_from
          AND (r.valid_to IS NULL OR hd.created_at < r.valid_to)
        ORDER BY r.valid_from DESC
        LIMIT 1
    ), d.default_timezone) AS timezone,
    CASE
        -- The legacy manual date picker encoded its selected day as midnight
        -- UTC. Preserve that selected day instead of shifting it again.
        WHEN hd.date = date_trunc('day', hd.date) THEN hd.date::date
        ELSE (hd.date AT TIME ZONE COALESCE((
            SELECT r.timezone
            FROM repair_timezone_ranges r
            WHERE r.username = u.username
              AND hd.created_at >= r.valid_from
              AND (r.valid_to IS NULL OR hd.created_at < r.valid_to)
            ORDER BY r.valid_from DESC
            LIMIT 1
        ), d.default_timezone))::date
    END AS new_entry_date
FROM habit_data hd
JOIN habits h ON h.id = hd.habit_id
JOIN users u ON u.id = h.user_id
JOIN repair_user_defaults d ON d.username = u.username;

CREATE TEMP TABLE repair_habit_targets ON COMMIT DROP AS
SELECT
    ht.id,
    COALESCE((
        SELECT r.timezone
        FROM repair_timezone_ranges r
        WHERE r.username = u.username
          AND ht.created_at >= r.valid_from
          AND (r.valid_to IS NULL OR ht.created_at < r.valid_to)
        ORDER BY r.valid_from DESC
        LIMIT 1
    ), d.default_timezone) AS timezone,
    CASE
        WHEN ht.date_start = date_trunc('day', ht.date_start) THEN ht.date_start::date
        ELSE (ht.date_start AT TIME ZONE COALESCE((
            SELECT r.timezone
            FROM repair_timezone_ranges r
            WHERE r.username = u.username
              AND ht.created_at >= r.valid_from
              AND (r.valid_to IS NULL OR ht.created_at < r.valid_to)
            ORDER BY r.valid_from DESC
            LIMIT 1
        ), d.default_timezone))::date
    END AS new_entry_date
FROM habit_targets ht
JOIN habits h ON h.id = ht.habit_id
JOIN users u ON u.id = h.user_id
JOIN repair_user_defaults d ON d.username = u.username;

-- Preview: inspect these rows before the COMMIT at the end of the script.
SELECT
    hd.id,
    u.username,
    hd.date AS original_timestamp,
    hd.entry_date AS previous_entry_date,
    r.timezone AS repair_timezone,
    r.new_entry_date
FROM repair_habit_data r
JOIN habit_data hd ON hd.id = r.id
JOIN habits h ON h.id = hd.habit_id
JOIN users u ON u.id = h.user_id
ORDER BY u.username, hd.created_at, hd.id;

UPDATE habit_data hd
SET entry_date = r.new_entry_date,
    origin_timezone = r.timezone
FROM repair_habit_data r
WHERE hd.id = r.id;

UPDATE habit_targets ht
SET entry_date = r.new_entry_date,
    origin_timezone = r.timezone
FROM repair_habit_targets r
WHERE ht.id = r.id;

COMMIT;
