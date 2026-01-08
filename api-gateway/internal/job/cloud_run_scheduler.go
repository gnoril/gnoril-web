package job

import (
	"context"
	"fmt"

	"google.golang.org/api/run/v1"
)

type CloudRunScheduler struct {
	JobName   string
	ProjectID string
	Region    string
	Service   *run.APIService
}

func NewCloudRunScheduler(ctx context.Context, projectID, region, jobName string) (*CloudRunScheduler, error) {
	service, err := run.NewService(ctx)
	if err != nil {
		return nil, fmt.Errorf("failed to create Cloud Run service: %w", err)
	}

	return &CloudRunScheduler{
		JobName:   jobName,
		ProjectID: projectID,
		Region:    region,
		Service:   service,
	}, nil
}

func (s *CloudRunScheduler) TriggerJob(jobID string) error {
	// Construct the parent path: projects/{project}/locations/{region}/jobs/{job}
	// parent := fmt.Sprintf("projects/%s/locations/%s/jobs/%s", s.ProjectID, s.Region, s.JobName)

	// Create execution request
	// req := &run.RunJobRequest{
	// 	// TODO: Implement argument overrides when correct type is identified
	// 	// Overrides: &run.JobOverrides{ ... }
	// }

	// _, err := s.Service.Projects.Locations.Jobs.Run(parent, req).Do()
	// if err != nil {
	// 	return fmt.Errorf("failed to trigger Cloud Run job: %w", err)
	// }

	// Mock implementation for now
	fmt.Printf("Mock: Triggering Cloud Run job %s (JobID: %s)\n", s.JobName, jobID)
	return nil
}
