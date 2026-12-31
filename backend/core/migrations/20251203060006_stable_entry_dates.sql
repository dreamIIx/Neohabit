-- +goose Up
-- +goose StatementBegin
ALTER TABLE habit_data
    ADD COLUMN IF NOT EXISTS entry_date DATE,
    ADD COLUMN IF NOT EXISTS origin_timezone TEXT;

ALTER TABLE habit_targets
    ADD COLUMN IF NOT EXISTS entry_date DATE,
    ADD COLUMN IF NOT EXISTS origin_timezone TEXT;

ALTER TABLE stopwatches
    ADD COLUMN IF NOT EXISTS entry_date DATE,
    ADD COLUMN IF NOT EXISTS origin_timezone TEXT;

UPDATE habit_data
SET entry_date = (date AT TIME ZONE 'UTC')::date
WHERE entry_date IS NULL;

UPDATE habit_data
SET origin_timezone = 'UTC'
WHERE origin_timezone IS NULL;

UPDATE habit_targets
SET entry_date = (date_start AT TIME ZONE 'UTC')::date
WHERE entry_date IS NULL;

UPDATE habit_targets
SET origin_timezone = 'UTC'
WHERE origin_timezone IS NULL;

CREATE INDEX IF NOT EXISTS idx_habit_data_habit_id_entry_date
    ON habit_data(habit_id, entry_date, date, id);

CREATE INDEX IF NOT EXISTS idx_habit_targets_habit_id_entry_date
    ON habit_targets(habit_id, entry_date, date_start, id);

CREATE OR REPLACE FUNCTION get_habit_data_jsonb(h_id UUID)
RETURNS jsonb
LANGUAGE sql
STABLE
AS $$
SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
        'id', hd.id,
        'date', hd.date,
        'entry_date', hd.entry_date,
        'origin_timezone', hd.origin_timezone,
        'value', hd.value,
        'duration', hd.duration,
        'pause_duration', hd.pause_duration,
        'created_at', hd.created_at,
        'updated_at', hd.updated_at
    ) ORDER BY
        COALESCE(hd.entry_date, (hd.date AT TIME ZONE 'UTC')::date),
        hd.date,
        hd.id
), '[]'::jsonb)
FROM habit_data hd
WHERE hd.habit_id = h_id;
$$;

CREATE OR REPLACE FUNCTION get_habit_targets_jsonb(h_id UUID)
RETURNS jsonb
LANGUAGE sql
STABLE
AS $$
SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
        'id', ht.id,
        'date_start', ht.date_start,
        'entry_date', ht.entry_date,
        'origin_timezone', ht.origin_timezone,
        'value', ht.value,
        'period', ht.period,
        'is_archiving', ht.is_archiving,
        'created_at', ht.created_at,
        'updated_at', ht.updated_at
    ) ORDER BY
        COALESCE(ht.entry_date, (ht.date_start AT TIME ZONE 'UTC')::date),
        ht.date_start,
        ht.id
), '[]'::jsonb)
FROM habit_targets ht
WHERE ht.habit_id = h_id;
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION get_habit_data_jsonb(h_id UUID)
RETURNS jsonb
LANGUAGE sql
STABLE
AS $$
SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
        'id', hd.id,
        'date', hd.date,
        'value', hd.value,
        'duration', hd.duration,
        'pause_duration', hd.pause_duration,
        'created_at', hd.created_at,
        'updated_at', hd.updated_at
    ) ORDER BY hd.date), '[]'::jsonb)
FROM habit_data hd
WHERE hd.habit_id = h_id;
$$;

CREATE OR REPLACE FUNCTION get_habit_targets_jsonb(h_id UUID)
RETURNS jsonb
LANGUAGE sql
STABLE
AS $$
SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
        'id', ht.id,
        'date_start', ht.date_start,
        'value', ht.value,
        'period', ht.period,
        'is_archiving', ht.is_archiving,
        'created_at', ht.created_at,
        'updated_at', ht.updated_at
    ) ORDER BY ht.date_start), '[]'::jsonb)
FROM habit_targets ht
WHERE ht.habit_id = h_id;
$$;

DROP INDEX IF EXISTS idx_habit_data_habit_id_entry_date;
DROP INDEX IF EXISTS idx_habit_targets_habit_id_entry_date;

ALTER TABLE habit_data
    DROP COLUMN IF EXISTS entry_date,
    DROP COLUMN IF EXISTS origin_timezone;

ALTER TABLE habit_targets
    DROP COLUMN IF EXISTS entry_date,
    DROP COLUMN IF EXISTS origin_timezone;

ALTER TABLE stopwatches
    DROP COLUMN IF EXISTS entry_date,
    DROP COLUMN IF EXISTS origin_timezone;
-- +goose StatementEnd
