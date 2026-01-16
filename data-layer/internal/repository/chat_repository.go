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

// PostgresChatSessionRepository implements ChatSessionRepository
type PostgresChatSessionRepository struct {
	db *gorm.DB
}

func NewPostgresChatSessionRepository(db *gorm.DB) *PostgresChatSessionRepository {
	return &PostgresChatSessionRepository{db: db}
}

func (r *PostgresChatSessionRepository) Get(ctx context.Context, id uuid.UUID) (*model.ChatSession, error) {
	var session model.ChatSession
	err := r.db.WithContext(ctx).First(&session, "id = ?", id).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, ErrNotFound
	}
	return &session, err
}

func (r *PostgresChatSessionRepository) List(ctx context.Context, filter ChatSessionFilter) ([]*model.ChatSession, string, error) {
	query := r.db.WithContext(ctx).
		Where("book_id = ? AND user_id = ?", filter.BookID, filter.UserID).
		Order("updated_at DESC, id DESC")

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
				query = query.Where("(updated_at, id) < (?, ?)", cursorTime, cursorID)
			}
		}
	}

	pageSize := filter.PageSize
	if pageSize <= 0 || pageSize > 100 {
		pageSize = 20
	}

	var sessions []*model.ChatSession
	err := query.Limit(pageSize + 1).Find(&sessions).Error
	if err != nil {
		return nil, "", err
	}

	// Check if there are more results
	var nextCursor string
	if len(sessions) > pageSize {
		sessions = sessions[:pageSize]
		last := sessions[len(sessions)-1]
		nextCursor = base64.StdEncoding.EncodeToString(
			[]byte(fmt.Sprintf("%s|%s", last.UpdatedAt.Format(time.RFC3339Nano), last.ID.String())),
		)
	}

	return sessions, nextCursor, nil
}

func (r *PostgresChatSessionRepository) Create(ctx context.Context, session *model.ChatSession) error {
	return r.db.WithContext(ctx).Create(session).Error
}

func (r *PostgresChatSessionRepository) Update(ctx context.Context, id uuid.UUID, title string) (*model.ChatSession, error) {
	var session model.ChatSession
	err := r.db.WithContext(ctx).Model(&session).Where("id = ?", id).Update("title", title).Error
	if err != nil {
		return nil, err
	}
	// Fetch the updated session
	err = r.db.WithContext(ctx).First(&session, "id = ?", id).Error
	return &session, err
}

// PostgresChatMessageRepository implements ChatMessageRepository
type PostgresChatMessageRepository struct {
	db *gorm.DB
}

func NewPostgresChatMessageRepository(db *gorm.DB) *PostgresChatMessageRepository {
	return &PostgresChatMessageRepository{db: db}
}

func (r *PostgresChatMessageRepository) List(ctx context.Context, filter ChatMessageFilter) ([]*model.ChatMessage, string, error) {
	query := r.db.WithContext(ctx).
		Where("session_id = ?", filter.SessionID).
		Order("created_at ASC, id ASC")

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

	var messages []*model.ChatMessage
	err := query.Limit(pageSize + 1).Find(&messages).Error
	if err != nil {
		return nil, "", err
	}

	// Check if there are more results
	var nextCursor string
	if len(messages) > pageSize {
		messages = messages[:pageSize]
		last := messages[len(messages)-1]
		nextCursor = base64.StdEncoding.EncodeToString(
			[]byte(fmt.Sprintf("%s|%s", last.CreatedAt.Format(time.RFC3339Nano), last.ID.String())),
		)
	}

	return messages, nextCursor, nil
}

func (r *PostgresChatMessageRepository) Create(ctx context.Context, message *model.ChatMessage) error {
	return r.db.WithContext(ctx).Create(message).Error
}
