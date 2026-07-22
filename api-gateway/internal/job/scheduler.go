package job

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"time"
)

// Scheduler defines the interface for triggering background jobs
type Scheduler interface {
	TriggerJob(jobID string) error
}

// HTTPJobScheduler implements Scheduler by making HTTP requests to a worker service
type HTTPJobScheduler struct {
	WorkerURL  string
	HttpClient *http.Client
}

func NewHTTPJobScheduler(workerURL string) *HTTPJobScheduler {
	return &HTTPJobScheduler{
		WorkerURL: workerURL,
		HttpClient: &http.Client{
			Timeout: 10 * time.Second,
		},
	}
}

func (s *HTTPJobScheduler) TriggerJob(jobID string) error {
	payload := map[string]string{
		"job_id": jobID,
	}

	jsonBody, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("failed to marshal job payload: %w", err)
	}

	// In the hybrid approach, we hit the /process endpoint
	url := fmt.Sprintf("%s/process", s.WorkerURL)

	req, err := http.NewRequest("POST", url, bytes.NewBuffer(jsonBody))
	if err != nil {
		return fmt.Errorf("failed to create request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := s.HttpClient.Do(req)
	if err != nil {
		return fmt.Errorf("failed to send trigger request: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusAccepted {
		return fmt.Errorf("job trigger failed with status: %d", resp.StatusCode)
	}

	return nil
}
