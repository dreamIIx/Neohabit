package repo

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"go.uber.org/zap"

	"neohabit/core/internal/adapter/repo/db"
	"neohabit/core/internal/entity"
)

const (
	queryReadTimezoneDefault = `
		SELECT default_timezone
		FROM timezone_settings
		WHERE user_id = $1`
	queryReadTimezoneRanges = `
		SELECT id, user_id, valid_from, valid_to, timezone, created_at, updated_at
		FROM timezone_ranges
		WHERE user_id = $1
		ORDER BY valid_from, id`
	queryUpsertTimezoneDefault = `
		INSERT INTO timezone_settings (user_id, default_timezone, created_at, updated_at)
		VALUES ($1, $2, $3, $3)
		ON CONFLICT (user_id) DO UPDATE
		SET default_timezone = EXCLUDED.default_timezone,
			updated_at = EXCLUDED.updated_at`
	queryDeleteTimezoneRanges = `DELETE FROM timezone_ranges WHERE user_id = $1`
	queryInsertTimezoneRange  = `
		INSERT INTO timezone_ranges (
			id, user_id, valid_from, valid_to, timezone, created_at, updated_at
		)
		VALUES ($1, $2, $3, $4, $5, $6, $6)`

	// timezoneRecalculationCTEs is shared by preview and update. Arguments are
	// user ID, proposed default timezone, and proposed ranges encoded as JSON.
	// Keeping all matching and change detection here makes both operations use
	// exactly the same half-open range and calendar-only semantics.
	timezoneRecalculationCTEs = `
WITH proposed_ranges AS (
	SELECT proposed.valid_from, proposed.valid_to, proposed.timezone
	FROM jsonb_to_recordset($3::jsonb) AS proposed(
		valid_from TIMESTAMPTZ,
		valid_to TIMESTAMPTZ,
		timezone TEXT
	)
),
matched_habit_data AS (
	SELECT
		hd.id,
		hd.date,
		hd.entry_date,
		hd.origin_timezone,
		hd.date_is_calendar_only,
		COALESCE(proposed.timezone, $2) AS matched_timezone
	FROM habit_data hd
	JOIN habits h ON h.id = hd.habit_id
	LEFT JOIN proposed_ranges proposed
		ON hd.date >= proposed.valid_from
		AND (proposed.valid_to IS NULL OR hd.date < proposed.valid_to)
	WHERE h.user_id = $1
),
calculated_habit_data AS (
	SELECT
		id,
		entry_date,
		origin_timezone,
		CASE
			WHEN date_is_calendar_only AND entry_date IS NOT NULL THEN entry_date
			ELSE (date AT TIME ZONE matched_timezone)::date
		END AS new_entry_date,
		matched_timezone AS new_origin_timezone
	FROM matched_habit_data
),
changed_habit_data AS (
	SELECT id, new_entry_date, new_origin_timezone
	FROM calculated_habit_data
	WHERE entry_date IS DISTINCT FROM new_entry_date
		OR origin_timezone IS DISTINCT FROM new_origin_timezone
),
matched_habit_targets AS (
	SELECT
		ht.id,
		ht.date_start,
		ht.entry_date,
		ht.origin_timezone,
		ht.date_is_calendar_only,
		COALESCE(proposed.timezone, $2) AS matched_timezone
	FROM habit_targets ht
	JOIN habits h ON h.id = ht.habit_id
	LEFT JOIN proposed_ranges proposed
		ON ht.date_start >= proposed.valid_from
		AND (proposed.valid_to IS NULL OR ht.date_start < proposed.valid_to)
	WHERE h.user_id = $1
),
calculated_habit_targets AS (
	SELECT
		id,
		entry_date,
		origin_timezone,
		CASE
			WHEN date_is_calendar_only AND entry_date IS NOT NULL THEN entry_date
			ELSE (date_start AT TIME ZONE matched_timezone)::date
		END AS new_entry_date,
		matched_timezone AS new_origin_timezone
	FROM matched_habit_targets
),
changed_habit_targets AS (
	SELECT id, new_entry_date, new_origin_timezone
	FROM calculated_habit_targets
	WHERE entry_date IS DISTINCT FROM new_entry_date
		OR origin_timezone IS DISTINCT FROM new_origin_timezone
),
matched_stopwatches AS (
	SELECT
		s.id,
		s.start_time,
		s.entry_date,
		s.origin_timezone,
		COALESCE(proposed.timezone, $2) AS matched_timezone
	FROM stopwatches s
	LEFT JOIN proposed_ranges proposed
		ON s.start_time >= proposed.valid_from
		AND (proposed.valid_to IS NULL OR s.start_time < proposed.valid_to)
	WHERE s.user_id = $1
),
calculated_stopwatches AS (
	SELECT
		id,
		entry_date,
		origin_timezone,
		(start_time AT TIME ZONE matched_timezone)::date AS new_entry_date,
		matched_timezone AS new_origin_timezone
	FROM matched_stopwatches
),
changed_stopwatches AS (
	SELECT id, new_entry_date, new_origin_timezone
	FROM calculated_stopwatches
	WHERE entry_date IS DISTINCT FROM new_entry_date
		OR origin_timezone IS DISTINCT FROM new_origin_timezone
)`

	queryCountAffectedTimezoneEntries = timezoneRecalculationCTEs + `
SELECT (
	(SELECT COUNT(*) FROM changed_habit_data)
	+ (SELECT COUNT(*) FROM changed_habit_targets)
	+ (SELECT COUNT(*) FROM changed_stopwatches)
)::integer`

	queryRecalculateTimezoneEntries = timezoneRecalculationCTEs + `,
updated_habit_data AS (
	UPDATE habit_data hd
	SET entry_date = changed.new_entry_date,
		origin_timezone = changed.new_origin_timezone
	FROM changed_habit_data changed
	WHERE hd.id = changed.id
	RETURNING hd.id
),
updated_habit_targets AS (
	UPDATE habit_targets ht
	SET entry_date = changed.new_entry_date,
		origin_timezone = changed.new_origin_timezone
	FROM changed_habit_targets changed
	WHERE ht.id = changed.id
	RETURNING ht.id
),
updated_stopwatches AS (
	UPDATE stopwatches s
	SET entry_date = changed.new_entry_date,
		origin_timezone = changed.new_origin_timezone
	FROM changed_stopwatches changed
	WHERE s.id = changed.id
	RETURNING s.id
)
SELECT (
	(SELECT COUNT(*) FROM updated_habit_data)
	+ (SELECT COUNT(*) FROM updated_habit_targets)
	+ (SELECT COUNT(*) FROM updated_stopwatches)
)::integer`
)

type TimezoneSettings struct {
	pool   db.PoolTX
	logger *zap.Logger
}

func NewTimezoneSettingsRepo(pool db.PoolTX, logger *zap.Logger) *TimezoneSettings {
	return &TimezoneSettings{pool: pool, logger: logger}
}

func (r *TimezoneSettings) executor(ctx context.Context) db.PoolTX {
	return db.ExecutorFromContext(ctx, r.pool)
}

func (r *TimezoneSettings) Read(ctx context.Context, userID uuid.UUID) (*entity.TimezoneSettings, error) {
	settings := &entity.TimezoneSettings{
		UserID:          userID,
		DefaultTimezone: "UTC",
		Ranges:          make([]entity.TimezoneRange, 0),
	}

	err := r.executor(ctx).QueryRow(ctx, queryReadTimezoneDefault, userID).Scan(&settings.DefaultTimezone)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("read timezone default: %w", err)
	}

	rows, err := r.executor(ctx).Query(ctx, queryReadTimezoneRanges, userID)
	if err != nil {
		return nil, fmt.Errorf("read timezone ranges: %w", err)
	}
	defer rows.Close()

	for rows.Next() {
		var timezoneRange entity.TimezoneRange
		if err := rows.Scan(
			&timezoneRange.ID,
			&timezoneRange.UserID,
			&timezoneRange.ValidFrom,
			&timezoneRange.ValidTo,
			&timezoneRange.Timezone,
			&timezoneRange.CreatedAt,
			&timezoneRange.UpdatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan timezone range: %w", err)
		}
		settings.Ranges = append(settings.Ranges, timezoneRange)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate timezone ranges: %w", err)
	}

	return settings, nil
}

func (r *TimezoneSettings) UpsertDefault(ctx context.Context, userID uuid.UUID, timezone string) error {
	_, err := r.executor(ctx).Exec(ctx, queryUpsertTimezoneDefault, userID, timezone, time.Now())
	if err != nil {
		return fmt.Errorf("upsert timezone default: %w", err)
	}
	return nil
}

func (r *TimezoneSettings) ReplaceRanges(ctx context.Context, userID uuid.UUID, ranges []entity.TimezoneRange) error {
	executor := r.executor(ctx)
	if _, err := executor.Exec(ctx, queryDeleteTimezoneRanges, userID); err != nil {
		return fmt.Errorf("delete timezone ranges: %w", err)
	}

	now := time.Now()
	for i := range ranges {
		timezoneRange := &ranges[i]
		_, err := executor.Exec(
			ctx,
			queryInsertTimezoneRange,
			timezoneRange.ID,
			userID,
			timezoneRange.ValidFrom,
			timezoneRange.ValidTo,
			timezoneRange.Timezone,
			now,
		)
		if err != nil {
			return fmt.Errorf("insert timezone range %s: %w", timezoneRange.ID, err)
		}
	}
	return nil
}

func (r *TimezoneSettings) CountAffectedEntries(
	ctx context.Context,
	userID uuid.UUID,
	settings *entity.TimezoneSettings,
) (int, error) {
	ranges, err := marshalTimezoneRanges(settings.Ranges)
	if err != nil {
		return 0, err
	}

	var affected int
	err = r.executor(ctx).QueryRow(
		ctx,
		queryCountAffectedTimezoneEntries,
		userID,
		settings.DefaultTimezone,
		ranges,
	).Scan(&affected)
	if err != nil {
		return 0, fmt.Errorf("count affected timezone entries: %w", err)
	}
	return affected, nil
}

func (r *TimezoneSettings) RecalculateEntries(
	ctx context.Context,
	userID uuid.UUID,
	settings *entity.TimezoneSettings,
) (int, error) {
	ranges, err := marshalTimezoneRanges(settings.Ranges)
	if err != nil {
		return 0, err
	}

	var affected int
	err = r.executor(ctx).QueryRow(
		ctx,
		queryRecalculateTimezoneEntries,
		userID,
		settings.DefaultTimezone,
		ranges,
	).Scan(&affected)
	if err != nil {
		return 0, fmt.Errorf("recalculate timezone entries: %w", err)
	}
	return affected, nil
}

func marshalTimezoneRanges(ranges []entity.TimezoneRange) (string, error) {
	if ranges == nil {
		ranges = make([]entity.TimezoneRange, 0)
	}
	encoded, err := json.Marshal(ranges)
	if err != nil {
		return "", fmt.Errorf("marshal timezone ranges: %w", err)
	}
	return string(encoded), nil
}
