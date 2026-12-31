package cases

import (
	"fmt"
	"time"
)

const calendarDateLayout = "2006-01-02"

func validateCalendarDate(value string) error {
	parsed, err := time.Parse(calendarDateLayout, value)
	if err != nil || parsed.Year() < 1 || parsed.Format(calendarDateLayout) != value {
		return fmt.Errorf("%w: %q must be a valid YYYY-MM-DD date", ErrInvalidEntryDate, value)
	}
	return nil
}

func resolveEntryDate(supplied *string, timestamp time.Time) (*string, error) {
	return resolveEntryDateWithTimezone(supplied, timestamp, "UTC")
}

func resolveEntryDateWithTimezone(supplied *string, timestamp time.Time, timezone string) (*string, error) {
	if supplied != nil {
		if err := validateCalendarDate(*supplied); err != nil {
			return nil, err
		}
		value := *supplied
		return &value, nil
	}

	location, err := time.LoadLocation(timezone)
	if err != nil {
		return nil, fmt.Errorf("%w: invalid origin timezone %q", ErrInvalidEntryDate, timezone)
	}
	value := timestamp.In(location).Format(calendarDateLayout)
	return &value, nil
}

func resolveEntryMetadata(
	suppliedEntryDate *string,
	suppliedOriginTimezone *string,
	timestamp time.Time,
) (*string, *string, error) {
	defaultTimezone := "UTC"
	if suppliedOriginTimezone != nil {
		defaultTimezone = *suppliedOriginTimezone
	}
	return resolveEntryMetadataWithDefault(
		suppliedEntryDate,
		suppliedOriginTimezone,
		timestamp,
		defaultTimezone,
	)
}

func resolveEntryMetadataWithDefault(
	suppliedEntryDate *string,
	suppliedOriginTimezone *string,
	timestamp time.Time,
	defaultTimezone string,
) (*string, *string, error) {
	originTimezone := suppliedOriginTimezone
	if originTimezone == nil {
		if defaultTimezone == "" {
			defaultTimezone = "UTC"
		}
		originTimezone = &defaultTimezone
	}

	entryDate, err := resolveEntryDateWithTimezone(suppliedEntryDate, timestamp, *originTimezone)
	if err != nil {
		return nil, nil, err
	}
	return entryDate, originTimezone, nil
}

func validateEntryDateRange(start, end *string) error {
	if start == nil || end == nil {
		return nil
	}
	if err := validateCalendarDate(*start); err != nil {
		return err
	}
	return validateCalendarDate(*end)
}
