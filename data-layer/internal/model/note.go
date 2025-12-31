package model

import (
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

// Note represents a standalone note in the sidebar
type Note struct {
	ID        uuid.UUID `gorm:"type:uuid;primaryKey"`
	BookID    uuid.UUID `gorm:"type:uuid;index;not null"`
	UserID    string    `gorm:"index;not null;size:255"`
	Title     string    `gorm:"size:500"`
	Content   string    `gorm:"type:text"` // Markdown content
	Version   int       `gorm:"default:1"`
	CreatedAt time.Time
	UpdatedAt time.Time

	// Relations
	Book Book `gorm:"foreignKey:BookID;constraint:OnDelete:CASCADE"`
	User User `gorm:"foreignKey:UserID"`
}

func (n *Note) BeforeCreate(tx *gorm.DB) error {
	if n.ID == uuid.Nil {
		n.ID = uuid.New()
	}
	return nil
}
