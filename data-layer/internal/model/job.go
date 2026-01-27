package model

import (
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

type ProcessingJob struct {
	ID                string  `gorm:"type:uuid;primary_key;"`
	UserID            string  `gorm:"not null;index"`
	FileURL           string  `gorm:"not null"`
	FileType          string  `gorm:"not null"`
	Title             string  `gorm:"not null"`
	Author            string  `gorm:"not null"`
	Status            string  `gorm:"not null;default:'pending'"` // pending, processing, completed, failed
	BookID            *string `gorm:"type:uuid"`
	ErrorMessage      string
	TokensUsed        int64  `gorm:"default:0"`
	CostBreakdownJSON string `gorm:"type:text"` // JSON with activity-level cost breakdown
	// Progress tracking
	CurrentStage    string    `gorm:"default:''"` // e.g., 'downloading', 'extracting', 'chunking'
	ProgressPercent int32     `gorm:"default:0"`  // 0-100
	ProgressMessage string    `gorm:"default:''"` // Human-readable message
	CoverImageURL   string    `gorm:""`           // Cover image URL from initial upload
	CreatedAt       time.Time `gorm:"autoCreateTime"`
	UpdatedAt       time.Time `gorm:"autoUpdateTime"`
}

func (j *ProcessingJob) BeforeCreate(tx *gorm.DB) (err error) {
	if j.ID == "" {
		j.ID = uuid.New().String()
	}
	return
}
