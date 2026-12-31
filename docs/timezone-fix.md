# Stable entry dates across timezones

Neohabit now stores a stable `entry_date` (`YYYY-MM-DD`) alongside the original
absolute timestamps. Heatmaps and period mutations use `entry_date`, so changing
the browser timezone no longer moves entries between days.

The existing `habit_data.date` and `habit_targets.date_start` values are kept for
compatibility and audit purposes. Old API clients can continue using the original
fields; new clients also send `entry_date` and, for timestamp-based entries,
`origin_timezone`.

The cell tooltip shows each entry's UTC offset at its recorded timestamp. Clicking
or tapping an offset reveals its IANA timezone (for example `Asia/Novosibirsk`);
clicking it again restores the compact offset. Aggregated periods provide an
individually expandable label for each distinct timezone/offset pair. The labels
wrap within the viewport, use larger touch targets on mobile, and reposition when
expanded or when the viewport is resized.

## Persistent timezone ranges

**Settings → Timezones** stores a default timezone and any number of occurrence-time
ranges in PostgreSQL. Inputs use local wall time in each range's own timezone, so
no manual UTC conversion is needed. Starts are inclusive and ends are exclusive;
an empty end makes a range open-ended. Overlapping ranges and invalid or ambiguous
local times are rejected.

New entries inherit the matching range. Increasing a single-timezone cell also
preserves that timezone instead of creating an entry with the browser's current
zone. Saving changed settings first previews the affected-entry count and, after
confirmation, atomically updates the ranges and recalculates existing entries.
Calendar-only entries retain their selected calendar day during recalculation.

The timezone-settings migration initializes the fallback to `UTC`. Set your real
fallback and ranges once in the UI after upgrading. The SQL script below is only
for the original one-time legacy repair; future travel and range changes should be
handled entirely through **Settings → Timezones**.

## Upgrade safely

1. Back up the database:

   ```bash
   docker compose exec -T postgres \
     sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' \
     > neohabit-before-tz-fix.dump
   ```

2. Build the custom images, or load the supplied archives and use the image-only override:

   ```bash
   # Build from source:
   docker compose -f docker-compose.yaml -f compose.local.yaml build backend frontend

   # Or, after loading the supplied archives with docker load, use
   # compose.images.yaml instead of compose.local.yaml below.
   ```

3. Start the fixed version without deleting any volumes:

   ```bash
   docker compose -f docker-compose.yaml -f compose.local.yaml \
     up -d --no-build --force-recreate backend frontend caddy
   ```

   The backend automatically applies the additive migration at startup. Do not
   use `docker compose down -v`: that would remove the database volume.

4. Fully reload the browser so old cached frontend assets are replaced.

## Correct existing entries

The schema migration initially assigns legacy rows their UTC calendar date. To
use your actual timezones instead, edit the marked configuration section in
[`scripts/repair_entry_dates.sql`](../scripts/repair_entry_dates.sql):

- Set your username and default IANA timezone.
- Add a range for each period spent in another timezone.
- Ranges are matched against `created_at`, when the entry was recorded, using
  `valid_from <= created_at < valid_to`.
- Rows outside all ranges use the default timezone.

Run it after starting the migrated backend:

```bash
docker compose exec -T postgres \
  sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  < scripts/repair_entry_dates.sql
```

The script validates the configured timezone names, prints a preview, and updates
only `entry_date` and `origin_timezone`. It does not alter the original timestamp
or value columns. It is intended to run once against legacy rows, before creating
new entries with the fixed application.

Old manual date-picker values stored at exactly midnight UTC retain their UTC
calendar date, which is the date originally selected in the form. Timestamp-based
entries are converted using the matched range or default timezone.

The backfill cannot restore rows that were already physically deleted. Recover
those from a database backup if necessary.

## Local source checks

```bash
cd frontend
npm ci
TZ=America/New_York npm test
TZ=Europe/Berlin npm test
TZ=Asia/Tokyo npm test
npm run build

cd ../backend
go test ./...
go build ./core/cmd/main.go
```
