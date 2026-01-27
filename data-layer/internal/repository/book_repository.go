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

// PostgresBookRepository implements BookRepository using Gorm
type PostgresBookRepository struct {
	db *gorm.DB
}

func NewPostgresBookRepository(db *gorm.DB) *PostgresBookRepository {
	return &PostgresBookRepository{db: db}
}

func (r *PostgresBookRepository) Get(ctx context.Context, id uuid.UUID) (*model.Book, error) {
	var book model.Book
	err := r.db.WithContext(ctx).First(&book, "id = ?", id).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, ErrNotFound
	}
	return &book, err
}

func (r *PostgresBookRepository) List(ctx context.Context, filter BookFilter) ([]*model.Book, string, error) {
	query := r.db.WithContext(ctx).Where("user_id = ?", filter.UserID).Order("created_at DESC, id DESC")

	// Apply search filters
	if filter.TitleContains != nil && *filter.TitleContains != "" {
		query = query.Where("title ILIKE ?", "%"+*filter.TitleContains+"%")
	}
	if filter.AuthorContains != nil && *filter.AuthorContains != "" {
		query = query.Where("author ILIKE ?", "%"+*filter.AuthorContains+"%")
	}
	if filter.FileType != nil && *filter.FileType != "" {
		query = query.Where("file_type = ?", *filter.FileType)
	}

	// Decode cursor if provided (format: timestamp|id)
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

	var books []*model.Book
	err := query.Limit(pageSize + 1).Find(&books).Error
	if err != nil {
		return nil, "", err
	}

	// Check if there are more results
	var nextCursor string
	if len(books) > pageSize {
		books = books[:pageSize]
		last := books[len(books)-1]
		nextCursor = base64.StdEncoding.EncodeToString(
			[]byte(fmt.Sprintf("%s|%s", last.CreatedAt.Format(time.RFC3339Nano), last.ID.String())),
		)
	}

	return books, nextCursor, nil
}

func (r *PostgresBookRepository) Create(ctx context.Context, book *model.Book) error {
	return r.db.WithContext(ctx).Create(book).Error
}

func (r *PostgresBookRepository) Update(ctx context.Context, book *model.Book) error {
	result := r.db.WithContext(ctx).Model(book).
		Where("id = ? AND version = ?", book.ID, book.Version).
		Updates(map[string]interface{}{
			"title":           book.Title,
			"author":          book.Author,
			"isbn":            book.ISBN,
			"cover_image_url": book.CoverImageURL,
			"file_url":        book.FileURL,
			"file_type":       book.FileType,
			"last_opened_at":  book.LastOpenedAt,
			"toc_json":        book.TocJSON,
			"version":         book.Version + 1,
		})

	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return ErrVersionConflict
	}
	book.Version++
	return nil
}

func (r *PostgresBookRepository) Delete(ctx context.Context, id uuid.UUID) error {
	return r.db.WithContext(ctx).Delete(&model.Book{}, "id = ?", id).Error
}
