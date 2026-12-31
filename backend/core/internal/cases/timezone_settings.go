package cases

import (
	"context"
	"fmt"
	"sort"
	"time"
	_ "time/tzdata"

	"github.com/google/uuid"

	"neohabit/core/internal/entity"
	"neohabit/core/internal/port"
	"neohabit/core/internal/port/repo"
	"neohabit/core/pkg/id"
)

type TimezoneSettingsCase struct {
	timezoneSettingsRepo repo.TimezoneSettingsRepo
	txManager            port.TransactionManager
}

func NewTimezoneSettingsCase(
	timezoneSettingsRepo repo.TimezoneSettingsRepo,
	txManager port.TransactionManager,
) *TimezoneSettingsCase {
	return &TimezoneSettingsCase{
		timezoneSettingsRepo: timezoneSettingsRepo,
		txManager:            txManager,
	}
}

func (c *TimezoneSettingsCase) Read(ctx context.Context, userID uuid.UUID) (*entity.TimezoneSettings, error) {
	settings, err := c.timezoneSettingsRepo.Read(ctx, userID)
	if err != nil {
		return nil, fmt.Errorf("read timezone settings: %w", err)
	}
	if settings.Ranges == nil {
		settings.Ranges = make([]entity.TimezoneRange, 0)
	}
	return settings, nil
}

func (c *TimezoneSettingsCase) Preview(
	ctx context.Context,
	userID uuid.UUID,
	settings *entity.TimezoneSettings,
) (int, error) {
	if err := prepareTimezoneSettings(settings); err != nil {
		return 0, err
	}

	affected, err := c.timezoneSettingsRepo.CountAffectedEntries(ctx, userID, settings)
	if err != nil {
		return 0, fmt.Errorf("preview timezone settings: %w", err)
	}
	return affected, nil
}

func (c *TimezoneSettingsCase) Update(
	ctx context.Context,
	userID uuid.UUID,
	settings *entity.TimezoneSettings,
) (int, error) {
	if err := prepareTimezoneSettings(settings); err != nil {
		return 0, err
	}

	var affected int
	_, err := c.txManager.WithTx(ctx, func(ctx context.Context) (any, error) {
		if err := c.timezoneSettingsRepo.UpsertDefault(ctx, userID, settings.DefaultTimezone); err != nil {
			return nil, fmt.Errorf("save default timezone: %w", err)
		}
		if err := c.timezoneSettingsRepo.ReplaceRanges(ctx, userID, settings.Ranges); err != nil {
			return nil, fmt.Errorf("replace timezone ranges: %w", err)
		}

		var err error
		affected, err = c.timezoneSettingsRepo.RecalculateEntries(ctx, userID, settings)
		if err != nil {
			return nil, fmt.Errorf("recalculate entries: %w", err)
		}
		return nil, nil
	})
	if err != nil {
		return 0, fmt.Errorf("update timezone settings: %w", err)
	}
	return affected, nil
}

// ResolveEntryMetadata applies the persisted settings only when the caller did
// not supply an origin timezone. Explicit metadata is retained for legacy
// single-timezone edits.
func (c *TimezoneSettingsCase) ResolveEntryMetadata(
	ctx context.Context,
	userID uuid.UUID,
	suppliedEntryDate *string,
	suppliedOriginTimezone *string,
	occurrence time.Time,
) (*string, *string, error) {
	if suppliedOriginTimezone != nil {
		return resolveEntryMetadata(suppliedEntryDate, suppliedOriginTimezone, occurrence)
	}

	settings, err := c.Read(ctx, userID)
	if err != nil {
		return nil, nil, err
	}
	timezone := timezoneForOccurrence(settings, occurrence)
	return resolveEntryMetadataWithDefault(
		suppliedEntryDate,
		suppliedOriginTimezone,
		occurrence,
		timezone,
	)
}

func prepareTimezoneSettings(settings *entity.TimezoneSettings) error {
	if settings == nil {
		return fmt.Errorf("%w: settings are required", ErrInvalidTimezoneSettings)
	}
	if err := validateTimezone(settings.DefaultTimezone); err != nil {
		return fmt.Errorf("%w: default timezone: %v", ErrInvalidTimezoneSettings, err)
	}
	if settings.Ranges == nil {
		return fmt.Errorf("%w: ranges are required", ErrInvalidTimezoneSettings)
	}

	seenIDs := make(map[uuid.UUID]struct{}, len(settings.Ranges))
	for i := range settings.Ranges {
		timezoneRange := &settings.Ranges[i]
		if timezoneRange.ValidFrom.IsZero() {
			return fmt.Errorf("%w: range %d valid_from is required", ErrInvalidTimezoneSettings, i)
		}
		if err := validateTimezone(timezoneRange.Timezone); err != nil {
			return fmt.Errorf("%w: range %d timezone: %v", ErrInvalidTimezoneSettings, i, err)
		}

		timezoneRange.ValidFrom = timezoneRange.ValidFrom.UTC()
		if timezoneRange.ValidTo != nil {
			validTo := timezoneRange.ValidTo.UTC()
			timezoneRange.ValidTo = &validTo
			if !validTo.After(timezoneRange.ValidFrom) {
				return fmt.Errorf(
					"%w: range %d valid_to must be after valid_from",
					ErrInvalidTimezoneSettings,
					i,
				)
			}
		}

		if timezoneRange.ID == uuid.Nil {
			timezoneRange.ID = id.New()
		}
		if _, exists := seenIDs[timezoneRange.ID]; exists {
			return fmt.Errorf("%w: duplicate range id %s", ErrInvalidTimezoneSettings, timezoneRange.ID)
		}
		seenIDs[timezoneRange.ID] = struct{}{}
	}

	ordered := append([]entity.TimezoneRange(nil), settings.Ranges...)
	sort.Slice(ordered, func(i, j int) bool {
		if ordered[i].ValidFrom.Equal(ordered[j].ValidFrom) {
			return ordered[i].ID.String() < ordered[j].ID.String()
		}
		return ordered[i].ValidFrom.Before(ordered[j].ValidFrom)
	})
	for i := 1; i < len(ordered); i++ {
		previous := &ordered[i-1]
		current := &ordered[i]
		if previous.ValidTo == nil || current.ValidFrom.Before(*previous.ValidTo) {
			return fmt.Errorf(
				"%w: ranges %s and %s overlap",
				ErrInvalidTimezoneSettings,
				previous.ID,
				current.ID,
			)
		}
	}

	return nil
}

func validateTimezone(timezone string) error {
	if timezone == "" || timezone == "Local" {
		return fmt.Errorf("%q is not an IANA timezone", timezone)
	}
	if _, err := time.LoadLocation(timezone); err != nil {
		return fmt.Errorf("%q is not an IANA timezone: %w", timezone, err)
	}
	return nil
}

func timezoneForOccurrence(settings *entity.TimezoneSettings, occurrence time.Time) string {
	if settings == nil {
		return "UTC"
	}
	for i := range settings.Ranges {
		timezoneRange := &settings.Ranges[i]
		if occurrence.Before(timezoneRange.ValidFrom) {
			continue
		}
		if timezoneRange.ValidTo != nil && !occurrence.Before(*timezoneRange.ValidTo) {
			continue
		}
		return timezoneRange.Timezone
	}
	if settings.DefaultTimezone == "" {
		return "UTC"
	}
	return settings.DefaultTimezone
}
