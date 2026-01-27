package repository

import (
	"errors"
	"gnoril/data-layer/internal/model"

	"gorm.io/gorm"
)

type PostgresJobRepository struct {
	db *gorm.DB
}

func NewPostgresJobRepository(db *gorm.DB) *PostgresJobRepository {
	return &PostgresJobRepository{db: db}
}

func (r *PostgresJobRepository) CreateJob(job *model.ProcessingJob) (*model.ProcessingJob, error) {
	if err := r.db.Create(job).Error; err != nil {
		return nil, err
	}
	return job, nil
}

func (r *PostgresJobRepository) GetJob(id string) (*model.ProcessingJob, error) {
	var job model.ProcessingJob
	if err := r.db.Where("id = ?", id).First(&job).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil
		}
		return nil, err
	}
	return &job, nil
}

func (r *PostgresJobRepository) UpdateJobStatus(id string, status string, bookID *string, errorMessage string, tokensUsed *int64, costBreakdownJSON *string) (*model.ProcessingJob, error) {
	var job model.ProcessingJob
	if err := r.db.First(&job, "id = ?", id).Error; err != nil {
		return nil, err
	}

	job.Status = status
	if bookID != nil {
		job.BookID = bookID
	}
	if errorMessage != "" {
		job.ErrorMessage = errorMessage
	}
	if tokensUsed != nil {
		job.TokensUsed = *tokensUsed
	}
	if costBreakdownJSON != nil {
		job.CostBreakdownJSON = *costBreakdownJSON
	}

	if err := r.db.Save(&job).Error; err != nil {
		return nil, err
	}
	return &job, nil
}

func (r *PostgresJobRepository) ListByUser(userID string) ([]*model.ProcessingJob, error) {
	var jobs []*model.ProcessingJob
	if err := r.db.Where("user_id = ?", userID).Order("created_at DESC").Limit(25).Find(&jobs).Error; err != nil {
		return nil, err
	}
	return jobs, nil
}

func (r *PostgresJobRepository) UpdateJobProgress(id string, stage string, percent int32, message string) (*model.ProcessingJob, error) {
	var job model.ProcessingJob
	if err := r.db.First(&job, "id = ?", id).Error; err != nil {
		return nil, err
	}

	job.CurrentStage = stage
	job.ProgressPercent = percent
	job.ProgressMessage = message

	if err := r.db.Save(&job).Error; err != nil {
		return nil, err
	}
	return &job, nil
}
