package model

import (
	"github.com/google/uuid"
)

// TagUsage tracks frequency of tags for autocomplete ranking
type TagUsage struct {
	UserID string    `gorm:"primaryKey;size:255"`
	BookID uuid.UUID `gorm:"type:uuid;primaryKey"`
	Tag    string    `gorm:"primaryKey;size:100"`
	Count  int       `gorm:"default:1"`

	// Relations
	User User `gorm:"foreignKey:UserID"`
	Book Book `gorm:"foreignKey:BookID;constraint:OnDelete:CASCADE"`
}
