-- +goose Up
-- +goose StatementBegin
CREATE TABLE timezone_settings (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    default_timezone TEXT NOT NULL DEFAULT 'UTC',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE timezone_ranges (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    valid_from TIMESTAMPTZ NOT NULL,
    valid_to TIMESTAMPTZ,
    timezone TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT timezone_ranges_valid_period CHECK (valid_to IS NULL OR valid_to > valid_from)
);

CREATE INDEX idx_timezone_ranges_user_valid_from
    ON timezone_ranges(user_id, valid_from, valid_to);

INSERT INTO timezone_settings (user_id, default_timezone)
SELECT id, 'UTC' FROM users
ON CONFLICT (user_id) DO NOTHING;

ALTER TABLE habit_data
    ADD COLUMN date_is_calendar_only BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE habit_targets
    ADD COLUMN date_is_calendar_only BOOLEAN NOT NULL DEFAULT FALSE;

-- Dates created by the legacy calendar-day repair path were represented by an
-- exact midnight UTC timestamp. Preserve that distinction for recalculation.
UPDATE habit_data
SET date_is_calendar_only = TRUE
WHERE date AT TIME ZONE 'UTC' = date_trunc('day', date AT TIME ZONE 'UTC');

UPDATE habit_targets
SET date_is_calendar_only = TRUE
WHERE date_start AT TIME ZONE 'UTC' = date_trunc('day', date_start AT TIME ZONE 'UTC');

-- Migration 20251203060006 intentionally left nullable stopwatch metadata for
-- compatibility. Initialize existing instants before range recalculation.
UPDATE stopwatches
SET entry_date = (start_time AT TIME ZONE 'UTC')::date
WHERE entry_date IS NULL AND start_time IS NOT NULL;

UPDATE stopwatches
SET origin_timezone = 'UTC'
WHERE origin_timezone IS NULL;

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
        'date_is_calendar_only', hd.date_is_calendar_only,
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
        'date_is_calendar_only', ht.date_is_calendar_only,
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

ALTER TABLE habit_data
    DROP COLUMN date_is_calendar_only;

ALTER TABLE habit_targets
    DROP COLUMN date_is_calendar_only;

DROP TABLE timezone_ranges;
DROP TABLE timezone_settings;
-- +goose StatementEnd
