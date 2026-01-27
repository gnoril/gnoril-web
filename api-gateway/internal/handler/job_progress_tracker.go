package handler

import (
	"context"
	"encoding/json"
	"log"
	"sync"
	"time"

	"gnoril/api-gateway/internal/client"
	"gnoril/api-gateway/internal/ws"
	pb "gnoril/data-layer/pkg/api/v1"
)

// JobProgressTracker tracks active jobs and broadcasts progress updates via WebSocket
type JobProgressTracker struct {
	hub       *ws.Hub
	dataLayer *client.DataLayerClient
	mu        sync.Mutex
	tracking  map[string]*trackedJob // jobID -> tracked job info
}

type trackedJob struct {
	JobID       string
	UserID      string
	LastStage   string
	LastPercent int32
	cancel      context.CancelFunc
}

// NewJobProgressTracker creates a new job progress tracker
func NewJobProgressTracker(hub *ws.Hub, dataLayer *client.DataLayerClient) *JobProgressTracker {
	return &JobProgressTracker{
		hub:       hub,
		dataLayer: dataLayer,
		tracking:  make(map[string]*trackedJob),
	}
}

// TrackJob starts tracking a job's progress and broadcasting updates
func (t *JobProgressTracker) TrackJob(jobID, userID string) {
	t.mu.Lock()
	defer t.mu.Unlock()

	// Already tracking?
	if _, exists := t.tracking[jobID]; exists {
		return
	}

	ctx, cancel := context.WithCancel(context.Background())
	tracked := &trackedJob{
		JobID:       jobID,
		UserID:      userID,
		LastStage:   "",
		LastPercent: 0,
		cancel:      cancel,
	}
	t.tracking[jobID] = tracked

	go t.pollJob(ctx, tracked)
}

// StopTracking stops tracking a job
func (t *JobProgressTracker) StopTracking(jobID string) {
	t.mu.Lock()
	defer t.mu.Unlock()

	if tracked, exists := t.tracking[jobID]; exists {
		tracked.cancel()
		delete(t.tracking, jobID)
	}
}

func (t *JobProgressTracker) pollJob(ctx context.Context, tracked *trackedJob) {
	ticker := time.NewTicker(1500 * time.Millisecond) // Poll every 1.5 seconds
	defer ticker.Stop()

	dlClient := pb.NewDataLayerServiceClient(t.dataLayer.GetConnection())

	for {
		select {
		case <-ctx.Done():
			log.Printf("[JobTracker] Stopped tracking job %s", tracked.JobID)
			return
		case <-ticker.C:
			job, err := dlClient.GetProcessingJob(ctx, &pb.GetProcessingJobRequest{Id: tracked.JobID})
			if err != nil {
				log.Printf("[JobTracker] Error getting job %s: %v", tracked.JobID, err)
				continue
			}

			// Check for changes
			if job.CurrentStage != tracked.LastStage || job.ProgressPercent != tracked.LastPercent {
				tracked.LastStage = job.CurrentStage
				tracked.LastPercent = job.ProgressPercent

				// Broadcast progress update
				t.broadcastProgress(tracked.UserID, job)
			}

			// Stop tracking if job is complete or failed
			if job.Status == "completed" || job.Status == "failed" {
				log.Printf("[JobTracker] Job %s finished with status: %s", tracked.JobID, job.Status)
				t.StopTracking(tracked.JobID)
				return
			}
		}
	}
}

func (t *JobProgressTracker) broadcastProgress(userID string, job *pb.ProcessingJob) {
	data, err := json.Marshal(job)
	if err != nil {
		log.Printf("[JobTracker] Error marshalling job: %v", err)
		return
	}

	msg := struct {
		Type   string          `json:"type"`
		Entity string          `json:"entity"`
		Action string          `json:"action"`
		Data   json.RawMessage `json:"data"`
	}{
		Type:   "sync",
		Entity: "job_progress",
		Action: "update",
		Data:   data,
	}

	msgBytes, _ := json.Marshal(msg)

	// Broadcast to all of user's WebSocket connections
	t.hub.Broadcast(userID, "", msgBytes, nil)
	log.Printf("[JobTracker] Broadcast progress for job %s: %s %d%%", job.Id, job.CurrentStage, job.ProgressPercent)
}
