package entity

import (
	"time"

	"github.com/google/uuid"
)

// TimezoneSettings contains the fallback timezone and the ordered-in-time,
// half-open ranges used to resolve an occurrence's origin timezone.
type TimezoneSettings struct {
	UserID          uuid.UUID
	DefaultTimezone string
	Ranges          []TimezoneRange
}

// TimezoneRange applies to occurrences in [ValidFrom, ValidTo). A nil ValidTo
// makes the range open-ended.
type TimezoneRange struct {
	ID        uuid.UUID  `json:"id"`
	UserID    uuid.UUID  `json:"-"`
	ValidFrom time.Time  `json:"valid_from"`
	ValidTo   *time.Time `json:"valid_to"`
	Timezone  string     `json:"timezone"`
	CreatedAt time.Time  `json:"-"`
	UpdatedAt time.Time  `json:"-"`
}
