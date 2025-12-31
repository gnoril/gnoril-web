package model

import (
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

// User represents a user account
type User struct {
	ID                uuid.UUID `gorm:"type:uuid;primaryKey"`
	Email             string    `gorm:"uniqueIndex;not null;size:255"`
	HomeShard         string    `gorm:"not null;size:50"`
	PreferredLanguage string    `gorm:"size:10;default:en"`
	Tier              string    `gorm:"size:20;default:free"`
	StorageUsedBytes  int64     `gorm:"default:0"`
	Version           int       `gorm:"default:1"`
	CreatedAt         time.Time
	UpdatedAt         time.Time
}

// BeforeCreate hook to generate UUID if not set
func (u *User) BeforeCreate(tx *gorm.DB) error {
	if u.ID == uuid.Nil {
		u.ID = uuid.New()
	}
	return nil
}
