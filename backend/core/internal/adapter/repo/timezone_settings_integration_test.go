package repo_test

import (
	"context"
	"database/sql"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/jackc/pgx/v5/stdlib"
	"go.uber.org/zap"

	adapterrepo "neohabit/core/internal/adapter/repo"
	"neohabit/core/internal/adapter/repo/db"
	"neohabit/core/internal/cases"
	"neohabit/core/internal/entity"
	"neohabit/core/migrations"
	"neohabit/core/pkg/logger"
)

// This test is opt-in because it migrates and truncates the configured
// database. NEOHABIT_TEST_PG_DSN must therefore refer to a disposable database.
func TestTimezoneSettingsRecalculationIntegration(t *testing.T) {
	dsn := os.Getenv("NEOHABIT_TEST_PG_DSN")
	if dsn == "" {
		t.Skip("NEOHABIT_TEST_PG_DSN is not set")
	}

	ctx := context.Background()
	sqlDB, err := sql.Open("pgx", dsn)
	if err != nil {
		t.Fatalf("open migration database: %v", err)
	}
	if err := migrations.Migrate(sqlDB, logger.NewWrapper(zap.NewNop())); err != nil {
		sqlDB.Close()
		t.Fatalf("migrate test database: %v", err)
	}
	if err := sqlDB.Close(); err != nil {
		t.Fatalf("close migration database: %v", err)
	}

	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatalf("open test pool: %v", err)
	}
	defer pool.Close()
	mustExecIntegration(t, ctx, pool, "DROP TRIGGER IF EXISTS reject_timezone_recalculation ON habit_data")
	mustExecIntegration(t, ctx, pool, "DROP FUNCTION IF EXISTS reject_timezone_recalculation()")
	mustExecIntegration(t, ctx, pool, "TRUNCATE users CASCADE")

	userID := uuid.MustParse("018f0000-0000-7000-8000-000000000001")
	habitID := uuid.MustParse("018f0000-0000-7000-8000-000000000002")
	otherUserID := uuid.MustParse("018f0000-0000-7000-8000-000000000003")
	otherHabitID := uuid.MustParse("018f0000-0000-7000-8000-000000000004")
	dataID := uuid.MustParse("018f0000-0000-7000-8000-000000000005")
	calendarDataID := uuid.MustParse("018f0000-0000-7000-8000-000000000006")
	targetID := uuid.MustParse("018f0000-0000-7000-8000-000000000007")
	stopwatchID := uuid.MustParse("018f0000-0000-7000-8000-000000000008")
	otherDataID := uuid.MustParse("018f0000-0000-7000-8000-000000000009")

	mustExecIntegration(t, ctx, pool,
		"INSERT INTO users (id, username, password) VALUES ($1, 'timezone-test', 'x'), ($2, 'other-timezone-test', 'x')",
		userID, otherUserID,
	)
	mustExecIntegration(t, ctx, pool,
		"INSERT INTO habits (id, user_id, name) VALUES ($1, $2, 'test'), ($3, $4, 'other')",
		habitID, userID, otherHabitID, otherUserID,
	)

	januaryOccurrence := time.Date(2025, time.January, 1, 0, 30, 0, 0, time.UTC)
	juneOccurrence := time.Date(2025, time.June, 1, 0, 30, 0, 0, time.UTC)
	mustExecIntegration(t, ctx, pool, `
		INSERT INTO habit_data (
			id, habit_id, date, value, entry_date, origin_timezone, date_is_calendar_only
		) VALUES
			($1, $3, $4, 1, '2025-01-01', 'UTC', FALSE),
			($2, $3, $4, 1, '2024-12-30', 'UTC', TRUE),
			($5, $6, $4, 1, '2025-01-01', 'UTC', FALSE)`,
		dataID, calendarDataID, habitID, januaryOccurrence, otherDataID, otherHabitID,
	)
	mustExecIntegration(t, ctx, pool, `
		INSERT INTO habit_targets (
			id, habit_id, date_start, value, period, entry_date, origin_timezone, date_is_calendar_only
		) VALUES ($1, $2, $3, 1, 1, '2025-06-01', 'UTC', FALSE)`,
		targetID, habitID, juneOccurrence,
	)
	mustExecIntegration(t, ctx, pool, `
		INSERT INTO stopwatches (id, user_id, start_time, entry_date, origin_timezone)
		VALUES ($1, $2, $3, '2025-01-01', 'UTC')`,
		stopwatchID, userID, januaryOccurrence,
	)

	timezoneRepo := adapterrepo.NewTimezoneSettingsRepo(pool, zap.NewNop())
	timezoneCase := cases.NewTimezoneSettingsCase(timezoneRepo, db.NewTxManager(pool))
	rangeEnd := time.Date(2025, time.January, 2, 0, 0, 0, 0, time.UTC)
	proposed := &entity.TimezoneSettings{
		DefaultTimezone: "America/New_York",
		Ranges: []entity.TimezoneRange{{
			ValidFrom: time.Date(2025, time.January, 1, 0, 0, 0, 0, time.UTC),
			ValidTo:   &rangeEnd,
			Timezone:  "Pacific/Auckland",
		}},
	}

	previewCount, err := timezoneCase.Preview(ctx, userID, proposed)
	if err != nil {
		t.Fatalf("preview: %v", err)
	}
	if previewCount != 4 {
		t.Fatalf("preview affected = %d, want 4", previewCount)
	}
	assertEntryMetadataIntegration(t, ctx, pool, "habit_data", dataID, "2025-01-01", "UTC")
	persisted, err := timezoneCase.Read(ctx, userID)
	if err != nil {
		t.Fatalf("read after preview: %v", err)
	}
	if persisted.DefaultTimezone != "UTC" || len(persisted.Ranges) != 0 {
		t.Fatalf("preview persisted settings: %+v", persisted)
	}

	updateCount, err := timezoneCase.Update(ctx, userID, proposed)
	if err != nil {
		t.Fatalf("update: %v", err)
	}
	if updateCount != previewCount {
		t.Fatalf("update affected = %d, preview affected = %d", updateCount, previewCount)
	}
	assertEntryMetadataIntegration(t, ctx, pool, "habit_data", dataID, "2025-01-01", "Pacific/Auckland")
	assertEntryMetadataIntegration(t, ctx, pool, "habit_data", calendarDataID, "2024-12-30", "Pacific/Auckland")
	assertEntryMetadataIntegration(t, ctx, pool, "habit_targets", targetID, "2025-05-31", "America/New_York")
	assertEntryMetadataIntegration(t, ctx, pool, "stopwatches", stopwatchID, "2025-01-01", "Pacific/Auckland")
	assertEntryMetadataIntegration(t, ctx, pool, "habit_data", otherDataID, "2025-01-01", "UTC")

	persisted, err = timezoneCase.Read(ctx, userID)
	if err != nil {
		t.Fatalf("read after update: %v", err)
	}
	if persisted.DefaultTimezone != proposed.DefaultTimezone || len(persisted.Ranges) != 1 {
		t.Fatalf("persisted settings = %+v, want one range and %q", persisted, proposed.DefaultTimezone)
	}
	if persisted.Ranges[0].ID != proposed.Ranges[0].ID {
		t.Fatalf("persisted range ID = %s, want supplied ID %s", persisted.Ranges[0].ID, proposed.Ranges[0].ID)
	}

	secondPreview, err := timezoneCase.Preview(ctx, userID, proposed)
	if err != nil {
		t.Fatalf("second preview: %v", err)
	}
	secondUpdate, err := timezoneCase.Update(ctx, userID, proposed)
	if err != nil {
		t.Fatalf("second update: %v", err)
	}
	if secondPreview != 0 || secondUpdate != 0 {
		t.Fatalf("unchanged recalculation counts = (%d, %d), want (0, 0)", secondPreview, secondUpdate)
	}

	backToUTC := &entity.TimezoneSettings{DefaultTimezone: "UTC", Ranges: []entity.TimezoneRange{}}
	utcPreview, err := timezoneCase.Preview(ctx, userID, backToUTC)
	if err != nil {
		t.Fatalf("UTC preview: %v", err)
	}
	utcUpdate, err := timezoneCase.Update(ctx, userID, backToUTC)
	if err != nil {
		t.Fatalf("UTC update: %v", err)
	}
	if utcPreview != 4 || utcUpdate != utcPreview {
		t.Fatalf("UTC recalculation counts = (%d, %d), want (4, 4)", utcPreview, utcUpdate)
	}
	assertEntryMetadataIntegration(t, ctx, pool, "habit_data", calendarDataID, "2024-12-30", "UTC")

	// Force the recalculation to fail after the settings writes. Both those
	// writes and every entry update must be rolled back by the transaction.
	mustExecIntegration(t, ctx, pool, `
		CREATE FUNCTION reject_timezone_recalculation() RETURNS trigger
		LANGUAGE plpgsql AS $$
		BEGIN
			RAISE EXCEPTION 'forced recalculation failure';
		END;
		$$`)
	mustExecIntegration(t, ctx, pool, `
		CREATE TRIGGER reject_timezone_recalculation
		BEFORE UPDATE OF entry_date, origin_timezone ON habit_data
		FOR EACH ROW EXECUTE FUNCTION reject_timezone_recalculation()`)

	failing := &entity.TimezoneSettings{DefaultTimezone: "Europe/Berlin", Ranges: []entity.TimezoneRange{}}
	if _, err := timezoneCase.Update(ctx, userID, failing); err == nil {
		t.Fatal("update with forced recalculation failure unexpectedly succeeded")
	}
	persisted, err = timezoneCase.Read(ctx, userID)
	if err != nil {
		t.Fatalf("read after rollback: %v", err)
	}
	if persisted.DefaultTimezone != "UTC" || len(persisted.Ranges) != 0 {
		t.Fatalf("settings writes were not rolled back: %+v", persisted)
	}
	assertEntryMetadataIntegration(t, ctx, pool, "habit_data", dataID, "2025-01-01", "UTC")
}

func mustExecIntegration(t *testing.T, ctx context.Context, pool *pgxpool.Pool, query string, args ...any) {
	t.Helper()
	if _, err := pool.Exec(ctx, query, args...); err != nil {
		t.Fatalf("execute test SQL: %v\n%s", err, query)
	}
}

func assertEntryMetadataIntegration(
	t *testing.T,
	ctx context.Context,
	pool *pgxpool.Pool,
	table string,
	id uuid.UUID,
	wantEntryDate string,
	wantOrigin string,
) {
	t.Helper()
	var entryDate *string
	var origin *string
	query := "SELECT entry_date::text, origin_timezone FROM " + table + " WHERE id = $1"
	if err := pool.QueryRow(ctx, query, id).Scan(&entryDate, &origin); err != nil {
		t.Fatalf("read %s %s metadata: %v", table, id, err)
	}
	if entryDate == nil || *entryDate != wantEntryDate || origin == nil || *origin != wantOrigin {
		t.Fatalf(
			"%s %s metadata = (%v, %v), want (%q, %q)",
			table,
			id,
			entryDate,
			origin,
			wantEntryDate,
			wantOrigin,
		)
	}
}
