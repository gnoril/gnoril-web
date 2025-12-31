package repository

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"gnoril/data-layer/internal/model"
)

// PostgresTagUsageRepository implements TagUsageRepository
type PostgresTagUsageRepository struct {
	db *gorm.DB
}

func NewPostgresTagUsageRepository(db *gorm.DB) *PostgresTagUsageRepository {
	return &PostgresTagUsageRepository{db: db}
}

func (r *PostgresTagUsageRepository) ListTop(ctx context.Context, userID string, bookID uuid.UUID, limit int) ([]*model.TagUsage, error) {
	var tags []*model.TagUsage
	err := r.db.WithContext(ctx).
		Where("user_id = ? AND book_id = ?", userID, bookID).
		Order("count DESC").
		Limit(limit).
		Find(&tags).Error
	return tags, err
}

func (r *PostgresTagUsageRepository) Increment(ctx context.Context, userID string, bookID uuid.UUID, tag string) error {
	tagUsage := &model.TagUsage{
		UserID: userID,
		BookID: bookID,
		Tag:    tag,
		Count:  1,
	}
	return r.db.WithContext(ctx).Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "user_id"}, {Name: "book_id"}, {Name: "tag"}},
		DoUpdates: clause.Assignments(map[string]interface{}{"count": gorm.Expr("tag_usages.count + 1")}),
	}).Create(tagUsage).Error
}

// PostgresUserSettingsRepository implements UserSettingsRepository
type PostgresUserSettingsRepository struct {
	db *gorm.DB
}

func NewPostgresUserSettingsRepository(db *gorm.DB) *PostgresUserSettingsRepository {
	return &PostgresUserSettingsRepository{db: db}
}

func (r *PostgresUserSettingsRepository) Get(ctx context.Context, userID string) (*model.UserSettings, error) {
	var settings model.UserSettings
	err := r.db.WithContext(ctx).First(&settings, "user_id = ?", userID).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, ErrNotFound
	}
	return &settings, err
}

func (r *PostgresUserSettingsRepository) Upsert(ctx context.Context, settings *model.UserSettings) error {
	return r.db.WithContext(ctx).Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "user_id"}},
		DoUpdates: clause.AssignmentColumns([]string{"theme", "sidebar_collapsed", "reader_config_json", "version"}),
	}).Create(settings).Error
}
