package job

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"os"

	cloudtasks "cloud.google.com/go/cloudtasks/apiv2"
	"cloud.google.com/go/cloudtasks/apiv2/cloudtaskspb"
	"google.golang.org/protobuf/types/known/durationpb"
)

// CloudTaskScheduler implements Scheduler by creating Cloud Tasks
type CloudTaskScheduler struct {
	ProjectID           string
	Region              string
	QueueName           string
	BookProcessorURL    string
	ServiceAccountEmail string
	client              *cloudtasks.Client
}

func NewCloudTaskScheduler() (*CloudTaskScheduler, error) {
	projectID := os.Getenv("GCP_PROJECT_ID")
	if projectID == "" {
		return nil, fmt.Errorf("GCP_PROJECT_ID environment variable is required")
	}

	region := os.Getenv("GCP_REGION")
	if region == "" {
		region = "asia-south2"
	}

	queueName := os.Getenv("CLOUD_TASKS_QUEUE_NAME")
	if queueName == "" {
		queueName = "book-processing"
	}

	bookProcessorURL := os.Getenv("INGESTION_LAYER_URL")
	if bookProcessorURL == "" {
		return nil, fmt.Errorf("INGESTION_LAYER_URL environment variable is required for Cloud Tasks")
	}

	serviceAccountEmail := os.Getenv("CLOUD_TASKS_SERVICE_ACCOUNT")
	if serviceAccountEmail == "" {
		// Use default compute service account
		serviceAccountEmail = fmt.Sprintf("%s-compute@developer.gserviceaccount.com", projectID)
	}

	ctx := context.Background()
	client, err := cloudtasks.NewClient(ctx)
	if err != nil {
		return nil, fmt.Errorf("failed to create Cloud Tasks client: %w", err)
	}

	return &CloudTaskScheduler{
		ProjectID:           projectID,
		Region:              region,
		QueueName:           queueName,
		BookProcessorURL:    bookProcessorURL,
		ServiceAccountEmail: serviceAccountEmail,
		client:              client,
	}, nil
}

func (s *CloudTaskScheduler) TriggerJob(jobID string) error {
	ctx := context.Background()

	// Construct queue path
	queuePath := fmt.Sprintf("projects/%s/locations/%s/queues/%s", s.ProjectID, s.Region, s.QueueName)

	// Create task payload
	payload := map[string]string{
		"job_id": jobID,
	}
	payloadBytes, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("failed to marshal task payload: %w", err)
	}

	// Create HTTP request for the task
	req := &cloudtaskspb.CreateTaskRequest{
		Parent: queuePath,
		Task: &cloudtaskspb.Task{
			MessageType: &cloudtaskspb.Task_HttpRequest{
				HttpRequest: &cloudtaskspb.HttpRequest{
					HttpMethod: cloudtaskspb.HttpMethod_POST,
					Url:        fmt.Sprintf("%s/process", s.BookProcessorURL),
					Headers: map[string]string{
						"Content-Type": "application/json",
					},
					Body: payloadBytes,
					AuthorizationHeader: &cloudtaskspb.HttpRequest_OidcToken{
						OidcToken: &cloudtaskspb.OidcToken{
							ServiceAccountEmail: s.ServiceAccountEmail,
							Audience:            s.BookProcessorURL,
						},
					},
				},
			},
			DispatchDeadline: durationpb.New(30 * 60 * 1000000000), // 30 minutes (max allowed)
		},
	}

	log.Printf("Creating Cloud Task for job %s in queue %s", jobID, queuePath)

	// Create the task
	task, err := s.client.CreateTask(ctx, req)
	if err != nil {
		return fmt.Errorf("failed to create Cloud Task: %w", err)
	}

	log.Printf("Cloud Task created successfully: %s", task.Name)
	return nil
}

func (s *CloudTaskScheduler) Close() error {
	return s.client.Close()
}
