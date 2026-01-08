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

func (r *PostgresJobRepository) UpdateJobStatus(id string, status string, bookID *string, errorMessage string) (*model.ProcessingJob, error) {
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

	if err := r.db.Save(&job).Error; err != nil {
		return nil, err
	}
	return &job, nil
}
