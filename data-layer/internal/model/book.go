package model

import (
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

// Book represents a book in the library
type Book struct {
	ID            uuid.UUID `gorm:"type:uuid;primaryKey"`
	UserID        string    `gorm:"index;not null;size:255"`
	Title         string    `gorm:"not null;size:2000"`
	Author        string    `gorm:"size:255"`
	ISBN          string    `gorm:"size:20"`
	CoverImageURL string    `gorm:"size:1000"`
	FileURL       string    `gorm:"not null;size:1000"`
	FileType      string    `gorm:"not null;size:10"` // 'epub' or 'pdf'
	Version       int       `gorm:"default:1"`
	CreatedAt     time.Time
	UpdatedAt     time.Time
	LastOpenedAt  *time.Time
	TocJSON       string `json:"toc_json"`

	// Relations
	User User `gorm:"foreignKey:UserID"`
}

func (b *Book) BeforeCreate(tx *gorm.DB) error {
	if b.ID == uuid.Nil {
		b.ID = uuid.New()
	}
	return nil
}
