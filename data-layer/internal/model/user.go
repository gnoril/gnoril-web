package model

import (
	"time"
)

// User represents a user account
type User struct {
	ID                string `gorm:"primaryKey;size:255"` // Changed to string to support External Auth Provider IDs (Zitadel)
	Email             string `gorm:"uniqueIndex;not null;size:255"`
	HomeShard         string `gorm:"not null;size:50"`
	PreferredLanguage string `gorm:"size:10;default:en"`
	Tier              string `gorm:"size:20;default:free"`
	AllowedTokens     int64  `gorm:"default:450000"`
	UsedTokens        int64  `gorm:"default:0"`
	StorageUsedBytes  int64  `gorm:"default:0"`
	Version           int    `gorm:"default:1"`
	CreatedAt         time.Time
	UpdatedAt         time.Time
}
