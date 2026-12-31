package repo

import (
	"context"

	"github.com/google/uuid"

	"neohabit/core/internal/entity"
)

type TimezoneSettingsRepo interface {
	Read(ctx context.Context, userID uuid.UUID) (*entity.TimezoneSettings, error)
	UpsertDefault(ctx context.Context, userID uuid.UUID, timezone string) error
	ReplaceRanges(ctx context.Context, userID uuid.UUID, ranges []entity.TimezoneRange) error
	CountAffectedEntries(ctx context.Context, userID uuid.UUID, settings *entity.TimezoneSettings) (int, error)
	RecalculateEntries(ctx context.Context, userID uuid.UUID, settings *entity.TimezoneSettings) (int, error)
}
