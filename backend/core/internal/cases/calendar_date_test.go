package cases

import (
	"errors"
	"testing"
	"time"
)

func TestResolveEntryDate(t *testing.T) {
	timestamp := time.Date(2025, time.January, 2, 0, 30, 0, 0, time.FixedZone("UTC+14", 14*60*60))

	t.Run("legacy timestamp falls back to its UTC calendar date", func(t *testing.T) {
		entryDate, err := resolveEntryDate(nil, timestamp)
		if err != nil {
			t.Fatalf("resolveEntryDate returned an error: %v", err)
		}
		if entryDate == nil || *entryDate != "2025-01-01" {
			t.Fatalf("entry date = %v, want 2025-01-01", entryDate)
		}
	})

	t.Run("valid supplied date is preserved", func(t *testing.T) {
		supplied := "2024-02-29"
		entryDate, err := resolveEntryDate(&supplied, timestamp)
		if err != nil {
			t.Fatalf("resolveEntryDate returned an error: %v", err)
		}
		if entryDate == nil || *entryDate != supplied {
			t.Fatalf("entry date = %v, want %s", entryDate, supplied)
		}
	})

	invalidDates := []string{
		"",
		"2025-2-03",
		"2025-02-30",
		"2023-02-29",
		"0000-01-01",
		"2025-01-01T00:00:00Z",
	}
	for _, supplied := range invalidDates {
		t.Run("rejects "+supplied, func(t *testing.T) {
			_, err := resolveEntryDate(&supplied, timestamp)
			if !errors.Is(err, ErrInvalidEntryDate) {
				t.Fatalf("error = %v, want ErrInvalidEntryDate", err)
			}
		})
	}
}

func TestResolveEntryMetadata(t *testing.T) {
	timestamp := time.Date(2025, time.June, 15, 23, 0, 0, 0, time.UTC)

	t.Run("legacy fallback records UTC origin", func(t *testing.T) {
		entryDate, originTimezone, err := resolveEntryMetadata(nil, nil, timestamp)
		if err != nil {
			t.Fatalf("resolveEntryMetadata returned an error: %v", err)
		}
		if entryDate == nil || *entryDate != "2025-06-15" {
			t.Fatalf("entry date = %v, want 2025-06-15", entryDate)
		}
		if originTimezone == nil || *originTimezone != "UTC" {
			t.Fatalf("origin timezone = %v, want UTC", originTimezone)
		}
	})

	t.Run("supplied metadata is preserved", func(t *testing.T) {
		suppliedEntryDate := "2025-06-16"
		suppliedOriginTimezone := "Pacific/Auckland"
		entryDate, originTimezone, err := resolveEntryMetadata(&suppliedEntryDate, &suppliedOriginTimezone, timestamp)
		if err != nil {
			t.Fatalf("resolveEntryMetadata returned an error: %v", err)
		}
		if entryDate == nil || *entryDate != suppliedEntryDate {
			t.Fatalf("entry date = %v, want %s", entryDate, suppliedEntryDate)
		}
		if originTimezone == nil || *originTimezone != suppliedOriginTimezone {
			t.Fatalf("origin timezone = %v, want %s", originTimezone, suppliedOriginTimezone)
		}
	})
}

func TestValidateEntryDateRange(t *testing.T) {
	validStart := "2025-01-01"
	validEnd := "2025-01-31"
	invalid := "2025-01-32"

	if err := validateEntryDateRange(&validStart, &validEnd); err != nil {
		t.Fatalf("valid range returned an error: %v", err)
	}
	if err := validateEntryDateRange(&invalid, &validEnd); !errors.Is(err, ErrInvalidEntryDate) {
		t.Fatalf("invalid range error = %v, want ErrInvalidEntryDate", err)
	}

	// A partial entry-date range intentionally uses the legacy timestamp path.
	if err := validateEntryDateRange(&invalid, nil); err != nil {
		t.Fatalf("partial range returned an error: %v", err)
	}
	if err := validateEntryDateRange(nil, &invalid); err != nil {
		t.Fatalf("partial range returned an error: %v", err)
	}
}
