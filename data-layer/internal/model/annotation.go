package model

import (
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

// Annotation represents a highlight or note on a specific location
type Annotation struct {
	ID           uuid.UUID `gorm:"type:uuid;primaryKey"`
	BookID       uuid.UUID `gorm:"type:uuid;index;not null"`
	UserID       string    `gorm:"index;not null;size:255"`
	CFIRange     string    `gorm:"size:500;not null"` // Location identifier
	Type         string    `gorm:"size:20;not null"`  // 'highlight' or 'note'
	Style        string    `gorm:"size:20"`           // 'background', 'text', 'underline', 'strike'
	Color        string    `gorm:"size:50"`           // RGBA or hex color
	Text         string    `gorm:"type:text"`         // The highlighted text
	Note         string    `gorm:"type:text"`         // User's note content
	ChapterTitle string    `gorm:"size:500"`
	Rects        string    `gorm:"type:jsonb"` // For PDF: [{x,y,w,h}]
	Version      int       `gorm:"default:1"`
	CreatedAt    time.Time
	UpdatedAt    time.Time

	// Relations
	Book Book `gorm:"foreignKey:BookID;constraint:OnDelete:CASCADE"`
	User User `gorm:"foreignKey:UserID"`
}

func (a *Annotation) BeforeCreate(tx *gorm.DB) error {
	if a.ID == uuid.Nil {
		a.ID = uuid.New()
	}
	return nil
}
