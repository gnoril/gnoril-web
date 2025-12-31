package model

import (
	"github.com/google/uuid"
)

// UserSettings stores global and reader-specific preferences
type UserSettings struct {
	UserID           uuid.UUID `gorm:"type:uuid;primaryKey"`
	Theme            string    `gorm:"size:20;default:light"` // 'light' or 'dark'
	SidebarCollapsed bool      `gorm:"default:false"`
	ReaderConfigJSON string    `gorm:"type:jsonb"` // {fontSize, fontFamily, lineHeight, margin, textAlign, invertColors}
	Version          int       `gorm:"default:1"`

	// Relations
	User User `gorm:"foreignKey:UserID"`
}
