package job

import (
	"context"
	"fmt"
	"log"
	"os"

	run "google.golang.org/api/run/v2"
)

// CloudRunJobScheduler implements Scheduler by triggering Cloud Run Jobs
type CloudRunJobScheduler struct {
	ProjectID string
	Region    string
	JobName   string
	service   *run.Service
}

func NewCloudRunJobScheduler() (*CloudRunJobScheduler, error) {
	projectID := os.Getenv("GCP_PROJECT_ID")
	if projectID == "" {
		return nil, fmt.Errorf("GCP_PROJECT_ID environment variable is required")
	}

	region := os.Getenv("GCP_REGION")
	if region == "" {
		region = "asia-south2" // Default region
	}

	jobName := os.Getenv("INGESTION_LAYER_JOB_NAME")
	if jobName == "" {
		jobName = "ingestion-layer"
	}

	ctx := context.Background()
	service, err := run.NewService(ctx)
	if err != nil {
		return nil, fmt.Errorf("failed to create Cloud Run service client: %w", err)
	}

	return &CloudRunJobScheduler{
		ProjectID: projectID,
		Region:    region,
		JobName:   jobName,
		service:   service,
	}, nil
}

func (s *CloudRunJobScheduler) TriggerJob(jobID string) error {
	ctx := context.Background()

	// Construct the parent path for the job
	parent := fmt.Sprintf("projects/%s/locations/%s/jobs/%s", s.ProjectID, s.Region, s.JobName)

	// Create execution request with job ID as environment variable override
	req := &run.GoogleCloudRunV2RunJobRequest{
		Overrides: &run.GoogleCloudRunV2Overrides{
			ContainerOverrides: []*run.GoogleCloudRunV2ContainerOverride{
				{
					Env: []*run.GoogleCloudRunV2EnvVar{
						{
							Name:  "JOB_ID",
							Value: jobID,
						},
					},
				},
			},
		},
	}

	log.Printf("Triggering Cloud Run Job: %s with job ID: %s", parent, jobID)

	// Execute the job
	operation, err := s.service.Projects.Locations.Jobs.Run(parent, req).Context(ctx).Do()
	if err != nil {
		return fmt.Errorf("failed to trigger Cloud Run Job: %w", err)
	}

	log.Printf("Cloud Run Job execution started: %s", operation.Name)
	return nil
}
