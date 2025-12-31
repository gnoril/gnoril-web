package repository

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"gnoril/data-layer/internal/model"
)

// PostgresReadingProgressRepository implements ReadingProgressRepository
type PostgresReadingProgressRepository struct {
	db *gorm.DB
}

func NewPostgresReadingProgressRepository(db *gorm.DB) *PostgresReadingProgressRepository {
	return &PostgresReadingProgressRepository{db: db}
}

func (r *PostgresReadingProgressRepository) Get(ctx context.Context, bookID uuid.UUID, userID string) (*model.ReadingProgress, error) {
	var progress model.ReadingProgress
	err := r.db.WithContext(ctx).First(&progress, "book_id = ? AND user_id = ?", bookID, userID).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, ErrNotFound
	}
	return &progress, err
}

func (r *PostgresReadingProgressRepository) Upsert(ctx context.Context, progress *model.ReadingProgress) error {
	return r.db.WithContext(ctx).Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "book_id"}, {Name: "user_id"}},
		DoUpdates: clause.AssignmentColumns([]string{"current_cfi", "progress_percent", "scale", "last_read_at", "version", "updated_at"}),
	}).Create(progress).Error
}

// PostgresAnnotationRepository implements AnnotationRepository
type PostgresAnnotationRepository struct {
	db *gorm.DB
}

func NewPostgresAnnotationRepository(db *gorm.DB) *PostgresAnnotationRepository {
	return &PostgresAnnotationRepository{db: db}
}

func (r *PostgresAnnotationRepository) Get(ctx context.Context, id uuid.UUID) (*model.Annotation, error) {
	var annotation model.Annotation
	err := r.db.WithContext(ctx).First(&annotation, "id = ?", id).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, ErrNotFound
	}
	return &annotation, err
}

func (r *PostgresAnnotationRepository) List(ctx context.Context, filter AnnotationFilter) ([]*model.Annotation, string, error) {
	query := r.db.WithContext(ctx).
		Where("book_id = ? AND user_id = ?", filter.BookID, filter.UserID).
		Order("created_at ASC, id ASC")

	// Apply filters
	if filter.Type != nil && *filter.Type != "" {
		query = query.Where("type = ?", *filter.Type)
	}
	if filter.Color != nil && *filter.Color != "" {
		query = query.Where("color = ?", *filter.Color)
	}

	// Decode cursor if provided
	if filter.PageToken != "" {
		decoded, err := base64.StdEncoding.DecodeString(filter.PageToken)
		if err == nil {
			var cursorTime time.Time
			var cursorID uuid.UUID
			_, err := fmt.Sscanf(string(decoded), "%s|%s", &cursorTime, &cursorID)
			if err == nil {
				query = query.Where("(created_at, id) > (?, ?)", cursorTime, cursorID)
			}
		}
	}

	pageSize := filter.PageSize
	if pageSize <= 0 || pageSize > 100 {
		pageSize = 50
	}

	var annotations []*model.Annotation
	err := query.Limit(pageSize + 1).Find(&annotations).Error
	if err != nil {
		return nil, "", err
	}

	// Check if there are more results
	var nextCursor string
	if len(annotations) > pageSize {
		annotations = annotations[:pageSize]
		last := annotations[len(annotations)-1]
		nextCursor = base64.StdEncoding.EncodeToString(
			[]byte(fmt.Sprintf("%s|%s", last.CreatedAt.Format(time.RFC3339Nano), last.ID.String())),
		)
	}

	return annotations, nextCursor, nil
}

func (r *PostgresAnnotationRepository) Create(ctx context.Context, annotation *model.Annotation) error {
	return r.db.WithContext(ctx).Create(annotation).Error
}

func (r *PostgresAnnotationRepository) Update(ctx context.Context, annotation *model.Annotation) error {
	result := r.db.WithContext(ctx).Model(annotation).
		Where("id = ? AND version = ?", annotation.ID, annotation.Version).
		Updates(map[string]interface{}{
			"cfi_range":     annotation.CFIRange,
			"type":          annotation.Type,
			"style":         annotation.Style,
			"color":         annotation.Color,
			"text":          annotation.Text,
			"note":          annotation.Note,
			"chapter_title": annotation.ChapterTitle,
			"rects":         annotation.Rects,
			"version":       annotation.Version + 1,
		})

	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return ErrVersionConflict
	}
	annotation.Version++
	return nil
}

func (r *PostgresAnnotationRepository) Delete(ctx context.Context, id uuid.UUID) error {
	return r.db.WithContext(ctx).Delete(&model.Annotation{}, "id = ?", id).Error
}
