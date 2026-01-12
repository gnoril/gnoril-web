package model

import (
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

// ChatSession groups messages into conversation threads
type ChatSession struct {
	ID        uuid.UUID `gorm:"type:uuid;primaryKey"`
	BookID    uuid.UUID `gorm:"type:uuid;index;not null"`
	UserID    string    `gorm:"index;not null;size:255"`
	Title     string    `gorm:"size:500"`
	CreatedAt time.Time
	UpdatedAt time.Time

	// Relations
	Book     Book          `gorm:"foreignKey:BookID;constraint:OnDelete:CASCADE"`
	User     User          `gorm:"foreignKey:UserID"`
	Messages []ChatMessage `gorm:"foreignKey:SessionID;constraint:OnDelete:CASCADE"`
}

func (c *ChatSession) BeforeCreate(tx *gorm.DB) error {
	if c.ID == uuid.Nil {
		c.ID = uuid.New()
	}
	return nil
}

// ChatMessage represents an individual message in a chat session
type ChatMessage struct {
	ID        uuid.UUID `gorm:"type:uuid;primaryKey"`
	SessionID uuid.UUID `gorm:"type:uuid;index;not null"`
	Role      string    `gorm:"size:20;not null"` // 'user' or 'assistant'
	Content   string    `gorm:"type:text;not null"`
	RefsJSON  string    `gorm:"type:jsonb"` // Stores mentions/tags metadata
	CreatedAt time.Time

	// Relations
	Session ChatSession `gorm:"foreignKey:SessionID;constraint:OnDelete:CASCADE"`
}

func (m *ChatMessage) BeforeCreate(tx *gorm.DB) error {
	if m.ID == uuid.Nil {
		m.ID = uuid.New()
	}
	if m.RefsJSON == "" {
		m.RefsJSON = "[]"
	}
	return nil
}
