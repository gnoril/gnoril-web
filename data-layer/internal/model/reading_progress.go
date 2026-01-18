package model

import (
	"time"

	"github.com/google/uuid"
	"gorm.io/datatypes"
)

// ReadingProgress tracks where the user left off in each book
type ReadingProgress struct {
	BookID          uuid.UUID `gorm:"type:uuid;primaryKey"`
	UserID          string    `gorm:"primaryKey;size:255"`
	CurrentCFI      string    `gorm:"size:500"` // EPUB CFI or PDF page
	ProgressPercent int       `gorm:"default:0"`
	Scale           float32   `gorm:"default:1.0"` // Zoom level for PDF
	RsvpProgress    datatypes.JSON
	LastReadAt      time.Time
	Version         int `gorm:"default:1"`
	CreatedAt       time.Time
	UpdatedAt       time.Time

	// Relations
	Book Book `gorm:"foreignKey:BookID;constraint:OnDelete:CASCADE"`
	User User `gorm:"foreignKey:UserID"`
}
