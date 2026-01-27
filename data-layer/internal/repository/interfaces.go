package repository

import (
	"context"

	"gnoril/data-layer/internal/model"

	"github.com/google/uuid"
)

// --- Filter Structs ---

// BookFilter defines filters for listing books
type BookFilter struct {
	UserID         string
	TitleContains  *string
	AuthorContains *string
	FileType       *string
	PageSize       int
	PageToken      string
}

// AnnotationFilter defines filters for listing annotations
type AnnotationFilter struct {
	BookID    uuid.UUID
	UserID    string
	Type      *string // 'highlight' or 'note'
	Color     *string
	PageSize  int
	PageToken string
}

// NoteFilter defines filters for listing notes
type NoteFilter struct {
	BookID        uuid.UUID
	UserID        string
	TitleContains *string
	PageSize      int
	PageToken     string
}

// ChatSessionFilter defines filters for listing chat sessions
type ChatSessionFilter struct {
	BookID        uuid.UUID
	UserID        string
	TitleContains *string
	PageSize      int
	PageToken     string
}

// ChatMessageFilter defines filters for listing chat messages
type ChatMessageFilter struct {
	SessionID uuid.UUID
	PageSize  int
	PageToken string
}

// --- Repository Interfaces ---

// UserRepository defines the interface for user data access
type UserRepository interface {
	Get(ctx context.Context, id string) (*model.User, error)
	GetByEmail(ctx context.Context, email string) (*model.User, error)
	Create(ctx context.Context, user *model.User) error
	Update(ctx context.Context, user *model.User) error
	AddTokens(ctx context.Context, userID string, tokens int64) error
	Delete(ctx context.Context, id string) error
}

// BookRepository defines the interface for book data access
type BookRepository interface {
	Get(ctx context.Context, id uuid.UUID) (*model.Book, error)
	List(ctx context.Context, filter BookFilter) ([]*model.Book, string, error)
	Create(ctx context.Context, book *model.Book) error
	Update(ctx context.Context, book *model.Book) error
	Delete(ctx context.Context, id uuid.UUID) error
}

// ReadingProgressRepository defines the interface for reading progress data access
type ReadingProgressRepository interface {
	Get(ctx context.Context, bookID uuid.UUID, userID string) (*model.ReadingProgress, error)
	Upsert(ctx context.Context, progress *model.ReadingProgress) error
}

// AnnotationRepository defines the interface for annotation data access
type AnnotationRepository interface {
	Get(ctx context.Context, id uuid.UUID) (*model.Annotation, error)
	List(ctx context.Context, filter AnnotationFilter) ([]*model.Annotation, string, error)
	Create(ctx context.Context, annotation *model.Annotation) error
	Update(ctx context.Context, annotation *model.Annotation) error
	Delete(ctx context.Context, id uuid.UUID) error
}

// NoteRepository defines the interface for note data access
type NoteRepository interface {
	Get(ctx context.Context, id uuid.UUID) (*model.Note, error)
	List(ctx context.Context, filter NoteFilter) ([]*model.Note, string, error)
	Create(ctx context.Context, note *model.Note) error
	Update(ctx context.Context, note *model.Note) error
	Delete(ctx context.Context, id uuid.UUID) error
}

// ChatSessionRepository defines the interface for chat session data access
type ChatSessionRepository interface {
	Get(ctx context.Context, id uuid.UUID) (*model.ChatSession, error)
	List(ctx context.Context, filter ChatSessionFilter) ([]*model.ChatSession, string, error)
	Create(ctx context.Context, session *model.ChatSession) error
	Update(ctx context.Context, id uuid.UUID, title string) (*model.ChatSession, error)
}

// ChatMessageRepository defines the interface for chat message data access
type ChatMessageRepository interface {
	List(ctx context.Context, filter ChatMessageFilter) ([]*model.ChatMessage, string, error)
	Create(ctx context.Context, message *model.ChatMessage) error
}

// TagUsageRepository defines the interface for tag usage data access
type TagUsageRepository interface {
	ListTop(ctx context.Context, userID string, bookID uuid.UUID, limit int) ([]*model.TagUsage, error)
	Increment(ctx context.Context, userID string, bookID uuid.UUID, tag string) error
}

// UserSettingsRepository defines the interface for user settings data access
type UserSettingsRepository interface {
	Get(ctx context.Context, userID string) (*model.UserSettings, error)
	Upsert(ctx context.Context, settings *model.UserSettings) error
}

// JobRepository defines the interface for job processing data access
type JobRepository interface {
	CreateJob(job *model.ProcessingJob) (*model.ProcessingJob, error)
	GetJob(id string) (*model.ProcessingJob, error)
	UpdateJobStatus(id string, status string, bookID *string, errorMessage string, tokensUsed *int64, costBreakdownJSON *string) (*model.ProcessingJob, error)
	UpdateJobProgress(id string, stage string, percent int32, message string) (*model.ProcessingJob, error)
	ListByUser(userID string) ([]*model.ProcessingJob, error)
}
