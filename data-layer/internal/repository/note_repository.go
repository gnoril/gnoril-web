package repository

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"gnoril/data-layer/internal/model"
)

// PostgresNoteRepository implements NoteRepository
type PostgresNoteRepository struct {
	db *gorm.DB
}

func NewPostgresNoteRepository(db *gorm.DB) *PostgresNoteRepository {
	return &PostgresNoteRepository{db: db}
}

func (r *PostgresNoteRepository) Get(ctx context.Context, id uuid.UUID) (*model.Note, error) {
	var note model.Note
	err := r.db.WithContext(ctx).First(&note, "id = ?", id).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, ErrNotFound
	}
	return &note, err
}

func (r *PostgresNoteRepository) List(ctx context.Context, filter NoteFilter) ([]*model.Note, string, error) {
	query := r.db.WithContext(ctx).
		Where("book_id = ? AND user_id = ?", filter.BookID, filter.UserID).
		Order("created_at DESC, id DESC")

	// Apply search filter
	if filter.TitleContains != nil && *filter.TitleContains != "" {
		query = query.Where("title ILIKE ?", "%"+*filter.TitleContains+"%")
	}

	// Decode cursor if provided
	if filter.PageToken != "" {
		decoded, err := base64.StdEncoding.DecodeString(filter.PageToken)
		if err == nil {
			var cursorTime time.Time
			var cursorID uuid.UUID
			_, err := fmt.Sscanf(string(decoded), "%s|%s", &cursorTime, &cursorID)
			if err == nil {
				query = query.Where("(created_at, id) < (?, ?)", cursorTime, cursorID)
			}
		}
	}

	pageSize := filter.PageSize
	if pageSize <= 0 || pageSize > 100 {
		pageSize = 20
	}

	var notes []*model.Note
	err := query.Limit(pageSize + 1).Find(&notes).Error
	if err != nil {
		return nil, "", err
	}

	// Check if there are more results
	var nextCursor string
	if len(notes) > pageSize {
		notes = notes[:pageSize]
		last := notes[len(notes)-1]
		nextCursor = base64.StdEncoding.EncodeToString(
			[]byte(fmt.Sprintf("%s|%s", last.CreatedAt.Format(time.RFC3339Nano), last.ID.String())),
		)
	}

	return notes, nextCursor, nil
}

func (r *PostgresNoteRepository) Create(ctx context.Context, note *model.Note) error {
	return r.db.WithContext(ctx).Create(note).Error
}

func (r *PostgresNoteRepository) Update(ctx context.Context, note *model.Note) error {
	result := r.db.WithContext(ctx).Model(note).
		Where("id = ? AND version = ?", note.ID, note.Version).
		Updates(map[string]interface{}{
			"title":   note.Title,
			"content": note.Content,
			"version": note.Version + 1,
		})

	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return ErrVersionConflict
	}
	note.Version++
	return nil
}

func (r *PostgresNoteRepository) Delete(ctx context.Context, id uuid.UUID) error {
	return r.db.WithContext(ctx).Delete(&model.Note{}, "id = ?", id).Error
}
