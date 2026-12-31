package cases

import (
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"neohabit/core/internal/entity"
)

func TestPrepareTimezoneSettingsValidation(t *testing.T) {
	start := time.Date(2025, time.January, 1, 0, 0, 0, 0, time.UTC)
	end := start.Add(24 * time.Hour)

	validRange := func() entity.TimezoneRange {
		return entity.TimezoneRange{
			ValidFrom: start,
			ValidTo:   &end,
			Timezone:  "Europe/Berlin",
		}
	}

	t.Run("accepts UTC and initializes missing range IDs", func(t *testing.T) {
		settings := &entity.TimezoneSettings{
			DefaultTimezone: "UTC",
			Ranges:          []entity.TimezoneRange{validRange()},
		}
		if err := prepareTimezoneSettings(settings); err != nil {
			t.Fatalf("prepareTimezoneSettings returned an error: %v", err)
		}
		if settings.Ranges[0].ID == uuid.Nil {
			t.Fatal("missing range ID was not initialized")
		}
	})

	t.Run("accepts adjacent half-open ranges", func(t *testing.T) {
		first := validRange()
		second := entity.TimezoneRange{
			ValidFrom: end,
			Timezone:  "America/New_York",
		}
		settings := &entity.TimezoneSettings{
			DefaultTimezone: "UTC",
			Ranges:          []entity.TimezoneRange{second, first},
		}
		if err := prepareTimezoneSettings(settings); err != nil {
			t.Fatalf("adjacent ranges returned an error: %v", err)
		}
	})

	t.Run("rejects omitted ranges", func(t *testing.T) {
		settings := &entity.TimezoneSettings{DefaultTimezone: "UTC"}
		assertInvalidTimezoneSettings(t, prepareTimezoneSettings(settings))
	})

	t.Run("rejects omitted valid_from", func(t *testing.T) {
		timezoneRange := validRange()
		timezoneRange.ValidFrom = time.Time{}
		settings := &entity.TimezoneSettings{
			DefaultTimezone: "UTC",
			Ranges:          []entity.TimezoneRange{timezoneRange},
		}
		assertInvalidTimezoneSettings(t, prepareTimezoneSettings(settings))
	})

	invalidDefaults := []string{"", "Local", "Not/A_Zone", "UTC+14"}
	for _, timezone := range invalidDefaults {
		t.Run("rejects default "+timezone, func(t *testing.T) {
			settings := &entity.TimezoneSettings{DefaultTimezone: timezone}
			assertInvalidTimezoneSettings(t, prepareTimezoneSettings(settings))
		})
	}

	t.Run("rejects invalid range timezone", func(t *testing.T) {
		timezoneRange := validRange()
		timezoneRange.Timezone = "Not/A_Zone"
		settings := &entity.TimezoneSettings{
			DefaultTimezone: "UTC",
			Ranges:          []entity.TimezoneRange{timezoneRange},
		}
		assertInvalidTimezoneSettings(t, prepareTimezoneSettings(settings))
	})

	for name, validTo := range map[string]time.Time{
		"equal":  start,
		"before": start.Add(-time.Second),
	} {
		t.Run("rejects valid_to "+name, func(t *testing.T) {
			timezoneRange := validRange()
			timezoneRange.ValidTo = &validTo
			settings := &entity.TimezoneSettings{
				DefaultTimezone: "UTC",
				Ranges:          []entity.TimezoneRange{timezoneRange},
			}
			assertInvalidTimezoneSettings(t, prepareTimezoneSettings(settings))
		})
	}

	overlapTests := map[string][2]entity.TimezoneRange{
		"partial": {
			{ValidFrom: start, ValidTo: &end, Timezone: "UTC"},
			{ValidFrom: end.Add(-time.Second), Timezone: "UTC"},
		},
		"contained": {
			{ValidFrom: start, ValidTo: &end, Timezone: "UTC"},
			{ValidFrom: start.Add(time.Hour), ValidTo: timePointer(end.Add(-time.Hour)), Timezone: "UTC"},
		},
		"open ended": {
			{ValidFrom: start, Timezone: "UTC"},
			{ValidFrom: end, Timezone: "UTC"},
		},
		"same start": {
			{ValidFrom: start, ValidTo: &end, Timezone: "UTC"},
			{ValidFrom: start, ValidTo: timePointer(end.Add(time.Hour)), Timezone: "UTC"},
		},
	}
	for name, ranges := range overlapTests {
		t.Run("rejects "+name+" overlap", func(t *testing.T) {
			settings := &entity.TimezoneSettings{
				DefaultTimezone: "UTC",
				Ranges:          []entity.TimezoneRange{ranges[1], ranges[0]},
			}
			assertInvalidTimezoneSettings(t, prepareTimezoneSettings(settings))
		})
	}

	t.Run("rejects duplicate supplied IDs", func(t *testing.T) {
		first := validRange()
		first.ID = uuid.New()
		second := entity.TimezoneRange{
			ID:        first.ID,
			ValidFrom: end,
			Timezone:  "UTC",
		}
		settings := &entity.TimezoneSettings{
			DefaultTimezone: "UTC",
			Ranges:          []entity.TimezoneRange{first, second},
		}
		assertInvalidTimezoneSettings(t, prepareTimezoneSettings(settings))
	})
}

func TestTimezoneForOccurrenceUsesHalfOpenRanges(t *testing.T) {
	start := time.Date(2025, time.January, 1, 0, 0, 0, 0, time.UTC)
	end := start.Add(24 * time.Hour)
	settings := &entity.TimezoneSettings{
		DefaultTimezone: "America/New_York",
		Ranges: []entity.TimezoneRange{
			{ValidFrom: start, ValidTo: &end, Timezone: "Pacific/Auckland"},
			{ValidFrom: end, Timezone: "Europe/Berlin"},
		},
	}

	tests := []struct {
		name       string
		occurrence time.Time
		want       string
	}{
		{name: "before first range uses default", occurrence: start.Add(-time.Nanosecond), want: "America/New_York"},
		{name: "valid_from is inclusive", occurrence: start, want: "Pacific/Auckland"},
		{name: "inside range", occurrence: start.Add(time.Hour), want: "Pacific/Auckland"},
		{name: "valid_to is exclusive and adjacent starts", occurrence: end, want: "Europe/Berlin"},
		{name: "open range", occurrence: end.Add(365 * 24 * time.Hour), want: "Europe/Berlin"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if got := timezoneForOccurrence(settings, test.occurrence); got != test.want {
				t.Fatalf("timezoneForOccurrence = %q, want %q", got, test.want)
			}
		})
	}
}

func TestResolveEntryMetadataWithDefault(t *testing.T) {
	occurrence := time.Date(2025, time.January, 1, 0, 30, 0, 0, time.UTC)

	t.Run("converts an instant in the matched timezone", func(t *testing.T) {
		entryDate, origin, err := resolveEntryMetadataWithDefault(nil, nil, occurrence, "America/New_York")
		if err != nil {
			t.Fatalf("resolveEntryMetadataWithDefault returned an error: %v", err)
		}
		if entryDate == nil || *entryDate != "2024-12-31" {
			t.Fatalf("entry date = %v, want 2024-12-31", entryDate)
		}
		if origin == nil || *origin != "America/New_York" {
			t.Fatalf("origin = %v, want America/New_York", origin)
		}
	})

	t.Run("preserves a supplied calendar date and explicit origin", func(t *testing.T) {
		suppliedDate := "2025-01-15"
		suppliedOrigin := "Europe/Berlin"
		entryDate, origin, err := resolveEntryMetadataWithDefault(
			&suppliedDate,
			&suppliedOrigin,
			occurrence,
			"Pacific/Auckland",
		)
		if err != nil {
			t.Fatalf("resolveEntryMetadataWithDefault returned an error: %v", err)
		}
		if *entryDate != suppliedDate || *origin != suppliedOrigin {
			t.Fatalf("metadata = (%q, %q), want (%q, %q)", *entryDate, *origin, suppliedDate, suppliedOrigin)
		}
	})

	t.Run("uses an explicit origin for an otherwise missing entry date", func(t *testing.T) {
		suppliedOrigin := "Pacific/Auckland"
		entryDate, origin, err := resolveEntryMetadataWithDefault(nil, &suppliedOrigin, occurrence, "UTC")
		if err != nil {
			t.Fatalf("resolveEntryMetadataWithDefault returned an error: %v", err)
		}
		if *entryDate != "2025-01-01" || *origin != suppliedOrigin {
			t.Fatalf("metadata = (%q, %q), want (2025-01-01, %q)", *entryDate, *origin, suppliedOrigin)
		}
	})
}

func assertInvalidTimezoneSettings(t *testing.T, err error) {
	t.Helper()
	if !errors.Is(err, ErrInvalidTimezoneSettings) {
		t.Fatalf("error = %v, want ErrInvalidTimezoneSettings", err)
	}
}

func timePointer(value time.Time) *time.Time {
	return &value
}
